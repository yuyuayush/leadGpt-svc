import { DeliveryMode } from "../constants/enums/sendJob.enums";
import { ReplyClassification } from "../constants/enums/webhook.enums";
import {
  campaignRepository,
  CampaignRepository,
} from "../repositories/campaign.repository";
import {
  mailboxRepository,
  MailboxRepository,
} from "../repositories/mailbox.repository";
import {
  prospectRepository,
  ProspectRepository,
} from "../repositories/prospect.repository";
import {
  sendJobRepository,
  SendJobRepository,
  sentEmailRepository,
  SentEmailRepository,
} from "../repositories/sendJob.repository";
import {
  inboundReplyRepository,
  InboundReplyRepository,
} from "../repositories/webhook.repository";

export class DashboardService {
  constructor(
    private readonly campaigns: CampaignRepository = campaignRepository,
    private readonly mailboxes: MailboxRepository = mailboxRepository,
    private readonly prospects: ProspectRepository = prospectRepository,
    private readonly sendJobs: SendJobRepository = sendJobRepository,
    private readonly sentEmails: SentEmailRepository = sentEmailRepository,
    private readonly inboundReplies: InboundReplyRepository = inboundReplyRepository
  ) {}

  async getDashboardStats(userId: string) {
    const [userCampaigns, userMailboxes] = await Promise.all([
      this.campaigns.findIdsByUserId(userId),
      this.mailboxes.findIdsByUserId(userId),
    ]);

    const campaignIds = userCampaigns.map((c) => c._id);
    const mailboxIds = userMailboxes.map((m) => m._id);

    const [
      totalProspects,
      totalRealEmailsSent,
      totalSimulatedEmails,
      totalReplies,
      interestedReplies,
      failedSends,
      activeCampaigns,
      recentReplies,
      dailySendsAgg,
    ] = await Promise.all([
      this.prospects.countByUserId(userId),
      this.sentEmails.countByCampaignIdsAndMode(campaignIds, DeliveryMode.REAL),
      this.sentEmails.countByCampaignIdsAndMode(
        campaignIds,
        DeliveryMode.DRY_RUN
      ),
      this.inboundReplies.countMatched(mailboxIds),
      this.inboundReplies.countMatched(
        mailboxIds,
        ReplyClassification.INTERESTED
      ),
      this.sendJobs.countFailedByCampaignIds(campaignIds),
      this.campaigns.countActiveByUserId(userId),
      this.inboundReplies.findRecentMatched(mailboxIds, 5),
      this.sentEmails.aggregateDailyRealSends(
        campaignIds,
        new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
      ),
    ]);

    const dailyMap = new Map(dailySendsAgg.map((d) => [d._id, d.count]));
    const dailySeries = [];
    for (let i = 4; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString("en-US", {
        weekday: "short",
        timeZone: "UTC",
      });
      dailySeries.push({
        date: key,
        label,
        sent: dailyMap.get(key) || 0,
      });
    }

    return {
      metrics: {
        totalProspects,
        totalRealEmailsSent,
        totalSimulatedEmails,
        totalReplies,
        interestedReplies,
        failedSends,
        activeCampaigns,
      },
      dailySeries,
      recentCampaigns: userCampaigns.slice(0, 5).map((c) => ({
        id: String(c._id),
        name: c.name,
        status: c.status,
        createdAt: c.createdAt,
        activatedAt: c.activatedAt,
      })),
      recentActivity: recentReplies.map((r) => ({
        id: String(r._id),
        from: r.from,
        subject: r.subject || "(no subject)",
        classification: r.classification,
        matchStatus: r.matchStatus,
        receivedAt: r.receivedAt,
      })),
    };
  }
}

export const dashboardService = new DashboardService();
