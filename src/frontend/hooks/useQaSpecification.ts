import {
  decideQaRecommendation,
  editQaSpecItem,
  fetchQaSpecStatus,
  fetchQaSpecVersion,
  fetchSavedQaSpec,
  resolveQaOpenQuestion,
  triggerGenerateQaSpec,
  updateQaSpecReview,
  upsertQaClarification,
} from '../services/forgeBridgeService';
import type {
  DecideQaRecommendationRequest,
  EditQaSpecItemRequest,
  QaSpecHistoryEntry,
  ResolveQaOpenQuestionRequest,
  StoredQaSpecification,
} from '../types';
import {
  useTeamLensSpecification,
  type LensHookTransport,
  type UseTeamLensSpecificationOptions,
} from './useTeamLensSpecification';

const QA_TRANSPORT: LensHookTransport<
  StoredQaSpecification,
  QaSpecHistoryEntry,
  EditQaSpecItemRequest,
  DecideQaRecommendationRequest,
  ResolveQaOpenQuestionRequest
> = {
  lensLabel: 'QA Specification',
  fetchSaved: fetchSavedQaSpec,
  triggerGenerate: triggerGenerateQaSpec,
  fetchStatus: fetchQaSpecStatus,
  editItem: editQaSpecItem,
  decideRecommendation: decideQaRecommendation,
  resolveOpenQuestion: resolveQaOpenQuestion,
  upsertClarification: upsertQaClarification,
  updateReviewStatus: updateQaSpecReview,
  fetchVersion: fetchQaSpecVersion,
};

export function useQaSpecification(options: UseTeamLensSpecificationOptions) {
  return useTeamLensSpecification(QA_TRANSPORT, options);
}
