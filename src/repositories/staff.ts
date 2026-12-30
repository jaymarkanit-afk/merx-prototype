import type { Role } from "./auth";
import type { ReadResult, WriteResult } from "./types";

export type StaffMember = { username: string; name: string; role: Role; active: boolean };

/** Someone who asked for access, waiting for a decision. */
export type AccessRequest = {
  userId: string;
  account: string;
  name: string;
  role: Role;
  requestedAt: string;
};

/**
 * The staff list and the requests to join it. An owner manages their own store's cashiers only:
 * nobody changes an owner, or themselves. Removing keeps the entry, so past sales still name them.
 */
export interface StaffRepository {
  list(): Promise<ReadResult<StaffMember[]>>;
  save(username: string, active: boolean): Promise<WriteResult>;
  /** The demo has no Register page, so nobody is ever waiting. */
  requests(): Promise<ReadResult<AccessRequest[]>>;
  decide(userId: string, approve: boolean): Promise<WriteResult>;
  /** A new password. Their old sign-ins end. */
  resetPassword(username: string, password: string): Promise<WriteResult>;
  /** This store's code. Owners only. */
  storeCode(): Promise<ReadResult<string>>;
  newStoreCode(): Promise<ReadResult<string>>;
}
