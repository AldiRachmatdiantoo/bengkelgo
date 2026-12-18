import type { Request, Response } from 'express';
import { currentUser } from '../../common/middlewares/auth';
import { input } from '../../common/middlewares/validate';
import { created, ok } from '../../common/utils/http';
import { sendStored } from '../../common/utils/storage';
import type {
  ApprovePayoutInput,
  BankAccountInput,
  CreatePayoutInput,
  ListPayoutsQuery,
  RejectPayoutInput,
  WalletQuery,
} from './wallet.schema';
import { walletService } from './wallet.service';

type IdParams = { id: string };

export const walletController = {
  // ---------- Customer ----------
  async confirmOrderComplete(req: Request, res: Response) {
    const { params } = input<unknown, unknown, IdParams>(req);
    const user = currentUser(req);
    ok(res, await walletService.confirmCompleteByCustomer(user.id, params.id, user.role));
  },

  // ---------- Workshop Owner ----------
  async getMyWallet(req: Request, res: Response) {
    ok(res, await walletService.getOwnerWallet(currentUser(req).id, input<unknown, WalletQuery>(req).query));
  },

  async updateMyBankAccount(req: Request, res: Response) {
    ok(res, await walletService.updateBankAccount(currentUser(req).id, input<BankAccountInput>(req).body));
  },

  async listMyPayouts(req: Request, res: Response) {
    ok(res, await walletService.listOwnerPayouts(currentUser(req).id, input<unknown, ListPayoutsQuery>(req).query));
  },

  async requestMyPayout(req: Request, res: Response) {
    created(res, await walletService.requestPayout(currentUser(req).id, input<CreatePayoutInput>(req).body));
  },

  async myPayoutProof(req: Request, res: Response) {
    const key = await walletService.getOwnerPayoutProof(currentUser(req).id, input<unknown, unknown, IdParams>(req).params.id);
    res.set('Cache-Control', 'private, no-store');
    await sendStored(res, key);
  },

  // ---------- Admin ----------
  async listAdminPayouts(req: Request, res: Response) {
    ok(res, await walletService.listAdminPayouts(input<unknown, ListPayoutsQuery>(req).query));
  },

  async approvePayout(req: Request, res: Response) {
    const { params, body } = input<ApprovePayoutInput, unknown, IdParams>(req);
    ok(res, await walletService.approvePayout(currentUser(req).id, params.id, body, req.file));
  },

  async rejectPayout(req: Request, res: Response) {
    const { params, body } = input<RejectPayoutInput, unknown, IdParams>(req);
    ok(res, await walletService.rejectPayout(currentUser(req).id, params.id, body));
  },

  async adminPayoutProof(req: Request, res: Response) {
    const key = await walletService.getAdminPayoutProof(input<unknown, unknown, IdParams>(req).params.id);
    res.set('Cache-Control', 'private, no-store');
    await sendStored(res, key);
  },
};
