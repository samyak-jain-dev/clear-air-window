import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import type {
  CricketGround,
  MonitoringStation,
  PracticeRecommendation,
  StationReadingBundle,
} from '../types.js';
import { createInitialAlertState, type AlertStoreState } from './alertService.js';

export interface AirQualityRepository {
  saveGrounds(grounds: CricketGround[]): Promise<void>;
  saveStations(stations: MonitoringStation[]): Promise<void>;
  saveReadingBundle(bundle: StationReadingBundle): Promise<void>;
  saveRecommendation(recommendation: PracticeRecommendation, generatedAt: string): Promise<void>;
  getGrounds(): Promise<CricketGround[]>;
  getStations(): Promise<MonitoringStation[]>;
  getLatestReadings(): Promise<Record<string, StationReadingBundle>>;
  getAlertState(): Promise<AlertStoreState>;
  saveAlertState(state: AlertStoreState): Promise<void>;
}

interface LocalStoreSnapshot {
  grounds: CricketGround[];
  stations: MonitoringStation[];
  readingsByStation: Record<string, StationReadingBundle>;
  lastRecommendation: {
    generatedAt: string;
    recommendation: PracticeRecommendation;
  } | null;
  alertState?: AlertStoreState;
}

export class InMemoryRepository implements AirQualityRepository {
  private snapshot: LocalStoreSnapshot = {
    grounds: [],
    stations: [],
    readingsByStation: {},
    lastRecommendation: null,
  };

  async saveGrounds(grounds: CricketGround[]): Promise<void> {
    this.snapshot.grounds = grounds;
  }

  async saveStations(stations: MonitoringStation[]): Promise<void> {
    this.snapshot.stations = stations;
  }

  async saveReadingBundle(bundle: StationReadingBundle): Promise<void> {
    this.snapshot.readingsByStation[bundle.stationId] = bundle;
  }

  async saveRecommendation(recommendation: PracticeRecommendation, generatedAt: string): Promise<void> {
    this.snapshot.lastRecommendation = { generatedAt, recommendation };
  }

  async getGrounds(): Promise<CricketGround[]> {
    return this.snapshot.grounds;
  }

  async getStations(): Promise<MonitoringStation[]> {
    return this.snapshot.stations;
  }

  async getLatestReadings(): Promise<Record<string, StationReadingBundle>> {
    return { ...this.snapshot.readingsByStation };
  }

  async getAlertState(): Promise<AlertStoreState> {
    return this.snapshot.alertState ?? createInitialAlertState();
  }

  async saveAlertState(state: AlertStoreState): Promise<void> {
    this.snapshot.alertState = state;
  }
}

export class LocalJsonRepository implements AirQualityRepository {
  private readonly filePath: string;

  constructor(filePath = resolve(process.cwd(), '.local-data', 'store.json')) {
    this.filePath = filePath;
  }

  private async readSnapshot(): Promise<LocalStoreSnapshot> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      return JSON.parse(raw) as LocalStoreSnapshot;
    } catch {
      return {
        grounds: [],
        stations: [],
        readingsByStation: {},
        lastRecommendation: null,
      };
    }
  }

  private async writeSnapshot(snapshot: LocalStoreSnapshot): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(snapshot, null, 2), 'utf8');
  }

  async saveGrounds(grounds: CricketGround[]): Promise<void> {
    const snap = await this.readSnapshot();
    snap.grounds = grounds;
    await this.writeSnapshot(snap);
  }

  async saveStations(stations: MonitoringStation[]): Promise<void> {
    const snap = await this.readSnapshot();
    snap.stations = stations;
    await this.writeSnapshot(snap);
  }

  async saveReadingBundle(bundle: StationReadingBundle): Promise<void> {
    const snap = await this.readSnapshot();
    snap.readingsByStation[bundle.stationId] = bundle;
    await this.writeSnapshot(snap);
  }

  async saveRecommendation(recommendation: PracticeRecommendation, generatedAt: string): Promise<void> {
    const snap = await this.readSnapshot();
    snap.lastRecommendation = { generatedAt, recommendation };
    await this.writeSnapshot(snap);
  }

  async getGrounds(): Promise<CricketGround[]> {
    return (await this.readSnapshot()).grounds;
  }

  async getStations(): Promise<MonitoringStation[]> {
    return (await this.readSnapshot()).stations;
  }

  async getLatestReadings(): Promise<Record<string, StationReadingBundle>> {
    return (await this.readSnapshot()).readingsByStation;
  }

  async getAlertState(): Promise<AlertStoreState> {
    return (await this.readSnapshot()).alertState ?? createInitialAlertState();
  }

  async saveAlertState(state: AlertStoreState): Promise<void> {
    const snap = await this.readSnapshot();
    snap.alertState = state;
    await this.writeSnapshot(snap);
  }
}

export interface DynamoTableNames {
  groundsTable: string;
  stationsTable: string;
  readingsTable: string;
  recommendationsTable: string;
  alertsTable: string;
}

export class DynamoDbRepository implements AirQualityRepository {
  private readonly docClient: DynamoDBDocumentClient;
  private readonly tables: DynamoTableNames;

  constructor(tables: DynamoTableNames, region = process.env.AWS_REGION || 'ap-south-1') {
    const client = new DynamoDBClient({ region });
    this.docClient = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
    this.tables = tables;
  }

  async saveGrounds(grounds: CricketGround[]): Promise<void> {
    await Promise.all(
      grounds.map((ground) =>
        this.docClient.send(
          new PutCommand({
            TableName: this.tables.groundsTable,
            Item: ground,
          }),
        ),
      ),
    );
  }

  async saveStations(stations: MonitoringStation[]): Promise<void> {
    await Promise.all(
      stations.map((station) =>
        this.docClient.send(
          new PutCommand({
            TableName: this.tables.stationsTable,
            Item: station,
          }),
        ),
      ),
    );
  }

  async saveReadingBundle(bundle: StationReadingBundle): Promise<void> {
    const timestamp = bundle.current?.reportedAt ?? new Date().toISOString();
    // Retain reading snapshots for 90 days by default to support weekly & seasonal analytics.
    const retentionDays = Math.max(7, Number(process.env.READINGS_TTL_DAYS || '90'));
    const ttl = Math.floor(Date.now() / 1000) + retentionDays * 24 * 60 * 60;

    await this.docClient.send(
      new PutCommand({
        TableName: this.tables.readingsTable,
        Item: {
          stationId: bundle.stationId,
          timestamp,
          current: bundle.current,
          hourly: bundle.hourly,
          historyHourly: bundle.historyHourly ?? [],
          ttl,
        },
      }),
    );
  }

  async saveRecommendation(recommendation: PracticeRecommendation, generatedAt: string): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tables.recommendationsTable,
        Item: {
          recommendationId: 'latest-campus-window',
          generatedAt,
          recommendation,
        },
      }),
    );
  }

  async getGrounds(): Promise<CricketGround[]> {
    const result = await this.docClient.send(
      new ScanCommand({ TableName: this.tables.groundsTable }),
    );
    return (result.Items as CricketGround[] | undefined) ?? [];
  }

  async getStations(): Promise<MonitoringStation[]> {
    const result = await this.docClient.send(
      new ScanCommand({ TableName: this.tables.stationsTable }),
    );
    return (result.Items as MonitoringStation[] | undefined) ?? [];
  }

  async getLatestReadings(): Promise<Record<string, StationReadingBundle>> {
    const stations = await this.getStations();
    const entries = await Promise.all(
      stations.map(async (station) => {
        const result = await this.docClient.send(
          new QueryCommand({
            TableName: this.tables.readingsTable,
            KeyConditionExpression: 'stationId = :stationId',
            ExpressionAttributeValues: { ':stationId': station.stationId },
            ScanIndexForward: false,
            Limit: 1,
          }),
        );
        const item = result.Items?.[0] as
          | {
              current?: StationReadingBundle['current'];
              hourly?: StationReadingBundle['hourly'];
              historyHourly?: StationReadingBundle['historyHourly'];
            }
          | undefined;
        return [
          station.stationId,
          {
            stationId: station.stationId,
            current: item?.current ?? null,
            hourly: item?.hourly ?? [],
            historyHourly: item?.historyHourly ?? [],
          },
        ] as const;
      }),
    );

    return Object.fromEntries(entries);
  }

  async getAlertState(): Promise<AlertStoreState> {
    const result = await this.docClient.send(
      new GetCommand({
        TableName: this.tables.alertsTable,
        Key: { alertBucketId: 'campus-alerts' },
      }),
    );
    const item = result.Item as { state?: AlertStoreState } | undefined;
    return item?.state ?? createInitialAlertState();
  }

  async saveAlertState(state: AlertStoreState): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tables.alertsTable,
        Item: {
          alertBucketId: 'campus-alerts',
          updatedAt: new Date().toISOString(),
          state,
        },
      }),
    );
  }
}

export function createRepositoryFromEnv(): AirQualityRepository {
  if (process.env.DATA_STORE_MODE === 'dynamodb') {
    return new DynamoDbRepository({
      groundsTable: process.env.DYNAMODB_GROUNDS_TABLE || 'ClearAirGrounds',
      stationsTable: process.env.DYNAMODB_STATIONS_TABLE || 'ClearAirStations',
      readingsTable: process.env.DYNAMODB_READINGS_TABLE || 'ClearAirReadings',
      recommendationsTable:
        process.env.DYNAMODB_RECOMMENDATIONS_TABLE || 'ClearAirRecommendations',
      alertsTable: process.env.DYNAMODB_ALERTS_TABLE || 'ClearAirAlerts',
    });
  }
  return new LocalJsonRepository();
}
