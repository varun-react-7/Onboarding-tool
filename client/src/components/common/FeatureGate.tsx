import React from 'react';
import { useFeatureStore } from '../../stores/featureStore';

interface FeatureGateProps {
  feature: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

/**
 * FeatureGate — renders children only if the named feature flag is enabled.
 * Now properly subscribes to the flags array so it updates instantly when saved.
 */
export const FeatureGate: React.FC<FeatureGateProps> = ({
  feature,
  children,
  fallback = null,
}) => {
  // We subscribe to 'flags' and 'loading' directly so the component re-renders
  // whenever the store state changes.
  const flags = useFeatureStore((state) => state.flags);
  const loading = useFeatureStore((state) => state.loading);

  if (loading) {
    return null; // Prevent flash of content while flags are loading
  }

  const flag = flags.find((f) => f.key === feature);
  const isEnabled = flag?.is_enabled ?? false;

  if (isEnabled) {
    return <>{children}</>;
  }

  return <>{fallback}</>;
};
