export * from '../../shared/types';

/**
 * Minimal typed subset of the Forge resolver `req.context` object for
 * `confluence:contentAction` invocations.
 */
export interface ForgeResolverContext {
  cloudId?: string;
  accountId?: string;
  moduleKey?: string;
  siteUrl?: string;
  installContext?: string;
  extension?: {
    type?: string;
    location?: string;
    localId?: string;
    hostPageUrl?: string;
    content?: {
      id?: string;
      type?: string;
      subtype?: string;
    };
    space?: {
      id?: string;
      key?: string;
    };
  };
}
