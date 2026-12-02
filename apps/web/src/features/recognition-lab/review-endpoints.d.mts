import type { ReviewProvider, ReviewProtocol } from './review-providers';
export const REVIEW_PROVIDERS: Readonly<Record<ReviewProvider, { readonly label: string; readonly base: string }>>;
export function catalogEndpoint(provider: ReviewProvider, endpoint: string): string;
export function completionEndpoint(provider: ReviewProvider, endpoint: string, model: string, protocol: ReviewProtocol): string;
export function isOpenCodeClientOnly(model: string): boolean;
