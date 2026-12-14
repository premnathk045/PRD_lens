import {
  decideDesignRecommendation,
  editDesignSpecItem,
  fetchDesignSpecStatus,
  fetchDesignSpecVersion,
  fetchSavedDesignSpec,
  resolveDesignOpenQuestion,
  triggerGenerateDesignSpec,
  updateDesignSpecReview,
  upsertDesignClarification,
} from '../services/forgeBridgeService';
import type {
  DecideDesignRecommendationRequest,
  DesignSpecHistoryEntry,
  EditDesignSpecItemRequest,
  ResolveDesignOpenQuestionRequest,
  StoredDesignSpecification,
} from '../types';
import {
  useTeamLensSpecification,
  type LensHookTransport,
  type UseTeamLensSpecificationOptions,
} from './useTeamLensSpecification';

const DESIGN_TRANSPORT: LensHookTransport<
  StoredDesignSpecification,
  DesignSpecHistoryEntry,
  EditDesignSpecItemRequest,
  DecideDesignRecommendationRequest,
  ResolveDesignOpenQuestionRequest
> = {
  lensLabel: 'Design Specification',
  fetchSaved: fetchSavedDesignSpec,
  triggerGenerate: triggerGenerateDesignSpec,
  fetchStatus: fetchDesignSpecStatus,
  editItem: editDesignSpecItem,
  decideRecommendation: decideDesignRecommendation,
  resolveOpenQuestion: resolveDesignOpenQuestion,
  upsertClarification: upsertDesignClarification,
  updateReviewStatus: updateDesignSpecReview,
  fetchVersion: fetchDesignSpecVersion,
};

export function useDesignSpecification(
  options: UseTeamLensSpecificationOptions,
) {
  return useTeamLensSpecification(DESIGN_TRANSPORT, options);
}
