import api from './axios';
import type { Claim, ClaimMessage, ClaimPayload } from '../types/claim';
import type { Item } from '../types/item';

interface ClaimResponse {
  claim: Claim;
}

interface ClaimsResponse {
  claims: Claim[];
}

interface AcceptClaimResponse {
  claim: Claim;
  item: Item;
}

export const createClaimRequest = async (
  payload: ClaimPayload
): Promise<Claim> => {
  const { data } = await api.post<ClaimResponse>('/claims', payload);
  return data.claim;
};

export const getMyClaimsRequest = async (): Promise<Claim[]> => {
  const { data } = await api.get<ClaimsResponse>('/claims/my');
  return data.claims;
};

export const getClaimsForItemRequest = async (
  itemId: string
): Promise<Claim[]> => {
  const { data } = await api.get<ClaimsResponse>(`/claims/item/${itemId}`);
  return data.claims;
};

export const acceptClaimRequest = async (
  id: string
): Promise<AcceptClaimResponse> => {
  const { data } = await api.patch<AcceptClaimResponse>(`/claims/${id}/accept`);
  return data;
};

export const rejectClaimRequest = async (
  id: string,
  decisionNote?: string
): Promise<Claim> => {
  const { data } = await api.patch<ClaimResponse>(`/claims/${id}/reject`, {
    decisionNote,
  });
  return data.claim;
};

export const withdrawClaimRequest = async (id: string): Promise<void> => {
  await api.delete(`/claims/${id}`);
};

export const getClaimMessagesRequest = async (claimId: string): Promise<ClaimMessage[]> => {
  const { data } = await api.get<{ messages: ClaimMessage[] }>(`/claims/${claimId}/messages`);
  return data.messages;
};

export const sendClaimMessageRequest = async (claimId: string, body: string): Promise<ClaimMessage> => {
  const { data } = await api.post<{ message: ClaimMessage }>(`/claims/${claimId}/messages`, { body });
  return data.message;
};

/** Reporter (or guard) confirms the handover with the claimant's pickup code. */
export const completeHandoverRequest = async (claimId: string, pickupCode: string): Promise<Item> => {
  const { data } = await api.post<{ item: Item }>(`/claims/${claimId}/complete`, { pickupCode });
  return data.item;
};
