import { check, invokeFunction, supabase } from './supabase';
import type { NewRequest, Receipt, RequestDetails, RequestMessage, RequestSummary } from '../types/custody';

/** Asks the desk. Answers only whether questions follow, never what is there. */
export const sendRequest = (request: NewRequest) =>
  invokeFunction<{ request_id: string; state: 'QUESTIONS' | 'NOT_AT_DESK' }>('submit-request', request, 'Your request could not be sent. Please try again.');

export const getMyRequests = async () => check(await supabase.rpc('my_requests')) as RequestSummary[];

/** Null when it isn't this student's request. */
export const getMyRequest = async (id: string) => check(await supabase.rpc('my_request', { for_request: id })) as RequestDetails | null;

export const getRequestMessages = async (id: string) =>
  check(await supabase.from('request_messages').select('id, request_id, sender_kind, sender_name, body, created_at').eq('request_id', id).order('id')) as RequestMessage[];

export const sendRequestMessage = async (id: string, body: string) => {
  check(await supabase.rpc('send_request_message', { for_request: id, body }));
};

export const withdrawRequest = async (id: string) => {
  check(await supabase.rpc('withdraw_request', { for_request: id }));
};

export const appealRequest = async (id: string, reason: string) => {
  check(await supabase.rpc('appeal_request', { for_request: id, reason }));
};

export const getMyReceipts = async () => check(await supabase.rpc('my_receipts')) as Receipt[];

/** Works signed out. Null for an unknown code. */
export const checkReceipt = async (receipt: string) =>
  check(await supabase.rpc('check_receipt', { receipt })) as Omit<Receipt, 'code'> | null;
