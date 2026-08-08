/**
 * Provides frontend API wrappers and auth request handling for the client.
 *
 * File: frontend/src/api/claims.ts
 */

import api from './axios';
import type { Claim, ClaimPayload } from '../types/claim';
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
