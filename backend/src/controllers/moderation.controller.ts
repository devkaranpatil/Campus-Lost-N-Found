import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import ModerationReport, {
  MODERATION_STATUSES,
  REPORT_REASONS,
  type ReportReason,
} from '../models/ModerationReport.model';
import Item from '../models/Item.model';
import { AppError } from '../utils/AppError';
import { removeItem } from '../services/itemRemoval.service';
import { recordAudit } from '../services/audit.service';

const reportedBySelect = 'name email role';
const itemSummarySelect = 'title type category location status image reporter';

// @route  POST /api/items/:id/report
// @access Private
export const createModerationReport = asyncHandler(
  async (req: Request, res: Response) => {
    const itemId = String(req.params.id);

    if (!mongoose.Types.ObjectId.isValid(itemId)) {
      throw new AppError(400, 'Invalid item id');
    }

    const item = await Item.findById(itemId);
    if (!item) {
      throw new AppError(404, 'Item not found');
    }

    const rawReason = String(req.body.reason || '');
    if (!REPORT_REASONS.includes(rawReason as ReportReason)) {
      throw new AppError(400, 'Please select a valid reason');
    }
    const reason = rawReason as ReportReason;

    const details =
      typeof req.body.details === 'string'
        ? req.body.details.trim().slice(0, 500)
        : undefined;

    const existingPending = await ModerationReport.findOne({
      item: item._id,
      reportedBy: req.user!._id,
      status: 'PENDING',
    });
    if (existingPending) {
      throw new AppError(400, 'You have already reported this post');
    }

    const report = await ModerationReport.create({
      item: item._id,
      reportedBy: req.user!._id,
      reason,
      details,
      status: 'PENDING',
    });

    res.status(201).json({ report });
  }
);

// @route  GET /api/admin/reports?status=PENDING
// @access Private (admin only, enforced by route middleware)
export const getModerationReports = asyncHandler(
  async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (
      typeof req.query.status === 'string' &&
      (MODERATION_STATUSES as readonly string[]).includes(req.query.status)
    ) {
      filter.status = req.query.status;
    }

    const reports = await ModerationReport.find(filter)
      .populate('item', itemSummarySelect)
      .populate('reportedBy', reportedBySelect)
      .sort({ createdAt: -1 });

    res.status(200).json({ reports });
  }
);

// @route  PATCH /api/admin/reports/:id
// @access Private (admin only, enforced by route middleware)
// body: { action: 'RESOLVE' | 'DISMISS', resolutionNote?: string, deleteItem?: boolean }
export const resolveModerationReport = asyncHandler(
  async (req: Request, res: Response) => {
    const id = String(req.params.id);

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError(400, 'Invalid report id');
    }

    const report = await ModerationReport.findById(id);
    if (!report) {
      throw new AppError(404, 'Report not found');
    }

    if (report.status !== 'PENDING') {
      throw new AppError(400, 'This report has already been handled');
    }

    const action = String(req.body.action || '');
    if (!['RESOLVE', 'DISMISS'].includes(action)) {
      throw new AppError(400, "Action must be 'RESOLVE' or 'DISMISS'");
    }

    const resolutionNote =
      typeof req.body.resolutionNote === 'string'
        ? req.body.resolutionNote.trim().slice(0, 300)
        : undefined;

    let itemDeleted = false;

    if (action === 'RESOLVE' && req.body.deleteItem === true) {
      const item = await Item.findById(report.item);
      if (item) {
        // Also resolves the other pending reports on this item (including
        // this one, which is overwritten with the guard's note below).
        await removeItem(
          item,
          req.user!._id as mongoose.Types.ObjectId,
          'Post removed by moderation.'
        );
        itemDeleted = true;
      }
    }

    report.status = action === 'RESOLVE' ? 'RESOLVED' : 'DISMISSED';
    report.resolvedBy = req.user!._id as mongoose.Types.ObjectId;
    report.resolvedAt = new Date();
    report.resolutionNote = resolutionNote;
    report.itemDeleted = itemDeleted;
    await report.save();

    await recordAudit(
      req.user!,
      action === 'RESOLVE' ? 'REPORT_RESOLVED' : 'REPORT_DISMISSED',
      'MODERATION_REPORT',
      report._id as mongoose.Types.ObjectId,
      `${action === 'RESOLVE' ? 'Resolved' : 'Dismissed'} a ${report.reason.toLowerCase().replace(/_/g, ' ')} report${itemDeleted ? ' and removed the post' : ''}${resolutionNote ? ` - ${resolutionNote}` : ''}`
    );

    res.status(200).json({ report });
  }
);

// @route  GET /api/admin/stats
// @access Private (admin only, enforced by route middleware)
export const getAdminStats = asyncHandler(async (_req: Request, res: Response) => {
  const [itemsByStatus, pendingReports] = await Promise.all([
    Item.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ModerationReport.countDocuments({ status: 'PENDING' }),
  ]);

  const itemCounts = itemsByStatus.reduce<Record<string, number>>(
    (acc, entry) => {
      acc[entry._id] = entry.count;
      return acc;
    },
    {}
  );

  res.status(200).json({
    items: {
      open: itemCounts.OPEN || 0,
      claimed: itemCounts.CLAIMED || 0,
      returned: itemCounts.RETURNED || 0,
      archived: itemCounts.ARCHIVED || 0,
      total: Object.values(itemCounts).reduce((sum, n) => sum + n, 0),
    },
    pendingReports,
  });
});
