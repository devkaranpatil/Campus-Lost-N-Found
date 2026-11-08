import { ApiError, ITEM_SELECT, check, supabase, toClaim, toMessage, type ClaimRow, type MessageRow } from './supabase';
import type { Claim, ClaimMessage, ClaimPayload } from '../types/claim';
import type { Item } from '../types/item';
import { getItemRequest } from './items';

const CLAIM_SELECT = `*, items(${ITEM_SELECT}), claim_codes(pickup_code)`;

const loadClaim = async (id: string): Promise<Claim> => {
  const row = check(await supabase.from('claims').select(CLAIM_SELECT).eq('id', id).maybeSingle()) as ClaimRow | null;
  if (!row) throw new ApiError('Claim not found');
  return toClaim(row);
};

export const createClaimRequest = async (payload: ClaimPayload): Promise<Claim> => {
  const row = check(
    await supabase
      .from('claims')
      .insert({
        item_id: payload.itemId,
        student_name: payload.studentName.trim(),
        contact_number: payload.contactNumber.trim(),
        roll_number: payload.rollNumber?.trim() || null,
        study_year: payload.studyYear?.trim() || null,
        message: payload.message?.trim() || null,
        verification_answer: payload.verificationAnswer?.trim() || null,
      })
      .select('id')
      .single()
  ) as { id: string };
  return loadClaim(row.id);
};

export const getMyClaimsRequest = async (): Promise<Claim[]> => {
  const userId = (await supabase.auth.getUser()).data.user?.id ?? '';
  const rows = check(await supabase.from('claims').select(CLAIM_SELECT).eq('claimant_id', userId).order('created_at', { ascending: false }));
  return (rows as ClaimRow[]).map(toClaim);
};

/** Pending claims other students made on the caller's own reports. */
export const getIncomingClaimsRequest = async (): Promise<Claim[]> => {
  const userId = (await supabase.auth.getUser()).data.user?.id ?? '';
  const rows = check(await supabase
    .from('claims')
    .select(`*, items!inner(${ITEM_SELECT}), claim_codes(pickup_code)`)
    .eq('items.reporter_id', userId)
    .eq('status', 'PENDING')
    .order('created_at', { ascending: false }));
  return (rows as ClaimRow[]).map(toClaim);
};

export const getClaimsForItemRequest = async (itemId: string): Promise<Claim[]> => {
  const rows = check(await supabase.from('claims').select(CLAIM_SELECT).eq('item_id', itemId).order('created_at', { ascending: false }));
  return (rows as ClaimRow[]).map(toClaim);
};

export const acceptClaimRequest = async (id: string): Promise<{ claim: Claim; item: Item }> => {
  const result = check(await supabase.rpc('accept_claim', { claim_id: id })) as { item_id: string };
  return { claim: await loadClaim(id), item: await getItemRequest(result.item_id) };
};

export const rejectClaimRequest = async (id: string, decisionNote?: string): Promise<Claim> => {
  check(await supabase.rpc('reject_claim', { claim_id: id, note: decisionNote ?? null }));
  return loadClaim(id);
};

export const withdrawClaimRequest = async (id: string): Promise<void> => {
  check(await supabase.rpc('withdraw_claim', { claim_id: id }));
};

export const completeHandoverRequest = async (claimId: string, pickupCode: string): Promise<Item> => {
  const result = check(await supabase.rpc('complete_handover', { claim_id: claimId, pickup_code: pickupCode })) as { item_id: string };
  return getItemRequest(result.item_id);
};

export const getClaimMessagesRequest = async (claimId: string): Promise<ClaimMessage[]> => {
  const rows = check(await supabase.from('messages').select('*').eq('claim_id', claimId).order('created_at').limit(500));
  await supabase.rpc('mark_thread_read', { claim_id: claimId });
  return (rows as MessageRow[]).map(toMessage);
};

export const sendClaimMessageRequest = async (claimId: string, body: string): Promise<ClaimMessage> => {
  const row = check(await supabase.from('messages').insert({ claim_id: claimId, body: body.trim() }).select('*').single());
  return toMessage(row as MessageRow);
};
