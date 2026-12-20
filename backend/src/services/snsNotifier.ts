import { PublishCommand, SNSClient, SubscribeCommand } from '@aws-sdk/client-sns';
import type { AirQualityAlert } from '../types.js';

export interface SnsSubscriptionOutcome {
  subscribed: boolean;
  pendingConfirmation: boolean;
  message: string;
}

export interface AlertNotifier {
  publishAlert(alert: AirQualityAlert): Promise<boolean>;
  subscribeEmail(email: string): Promise<SnsSubscriptionOutcome>;
}

export class AwsSnsAlertNotifier implements AlertNotifier {
  private readonly client: SNSClient;
  private readonly topicArn: string;

  constructor(topicArn: string, region = process.env.AWS_REGION || 'ap-south-1') {
    this.topicArn = topicArn;
    this.client = new SNSClient({ region });
  }

  async publishAlert(alert: AirQualityAlert): Promise<boolean> {
    try {
      await this.client.send(
        new PublishCommand({
          TopicArn: this.topicArn,
          Subject: `[Clear Air Window] ${alert.title}`.slice(0, 100),
          Message: [
            `Severity: ${alert.severity.toUpperCase()}`,
            `Alert: ${alert.title}`,
            alert.message,
            `Time: ${alert.triggeredAt}`,
          ].join('\n'),
        }),
      );
      return true;
    } catch {
      return false;
    }
  }

  async subscribeEmail(email: string): Promise<SnsSubscriptionOutcome> {
    try {
      await this.client.send(
        new SubscribeCommand({
          TopicArn: this.topicArn,
          Protocol: 'email',
          Endpoint: email,
        }),
      );
      return {
        subscribed: true,
        pendingConfirmation: true,
        message: `AWS SNS confirmation email sent to ${email}. Confirm it in your inbox to receive alerts.`,
      };
    } catch {
      return {
        subscribed: false,
        pendingConfirmation: false,
        message: 'Could not register email with AWS SNS right now. In-app alerts remain active.',
      };
    }
  }
}

export function createAlertNotifierFromEnv(): AlertNotifier | null {
  const topicArn = process.env.ALERTS_SNS_TOPIC_ARN?.trim();
  if (!topicArn) return null;
  return new AwsSnsAlertNotifier(topicArn);
}
