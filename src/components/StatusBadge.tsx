import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MinusCircle,
  XCircle,
} from 'lucide-react';
import { getStatusMeta } from '../utils/statusConfig.ts';

interface StatusBadgeProps {
  status?: string | null;
  label?: string;
  size?: 'xs' | 'sm' | 'md';
  showIcon?: boolean;
  className?: string;
}

export default function StatusBadge({
  status,
  label,
  size = 'sm',
  showIcon = true,
  className = '',
}: StatusBadgeProps) {
  const normalized = String(status || 'UNKNOWN').trim().toUpperCase();
  const meta = getStatusMeta(normalized, label);

  const sizeClass =
    size === 'xs'
      ? 'px-2 py-0.5 text-[10px] gap-1'
      : size === 'md'
      ? 'px-3 py-1.5 text-xs gap-1.5'
      : 'px-2.5 py-1 text-[11px] gap-1.5';

  const iconSize = size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5';

  const renderIcon = () => {
    if (!showIcon) return null;
    if (normalized === 'SYNCING') {
      return <Loader2 className={`${iconSize} animate-spin shrink-0`} aria-hidden="true" />;
    }
    if (normalized === 'EXPIRED' || normalized === 'REJECTED' || normalized === 'CONNECTION_ERROR' || normalized === 'SUSPENDED') {
      return <XCircle className={`${iconSize} shrink-0`} aria-hidden="true" />;
    }
    if (normalized === 'URGENT' || normalized === 'RETURNED_FOR_CORRECTION' || normalized === 'MAINTENANCE') {
      return <AlertTriangle className={`${iconSize} shrink-0`} aria-hidden="true" />;
    }
    if (normalized === 'EXPIRING_SOON' || normalized.includes('PENDING') || normalized === 'PARKING' || normalized === 'OPEN') {
      return <Clock className={`${iconSize} shrink-0`} aria-hidden="true" />;
    }
    if (normalized === 'NOT_UPLOADED' || normalized === 'REPLACED' || normalized === 'INACTIVE' || normalized === 'REASSIGNED') {
      return <MinusCircle className={`${iconSize} shrink-0`} aria-hidden="true" />;
    }
    if (meta.tone === 'green' || meta.tone === 'blue' || meta.tone === 'teal') {
      return <CheckCircle2 className={`${iconSize} shrink-0`} aria-hidden="true" />;
    }
    return <AlertCircle className={`${iconSize} shrink-0`} aria-hidden="true" />;
  };

  return (
    <span
      className={`inline-flex items-center font-semibold tracking-wide uppercase rounded-md border whitespace-nowrap ${meta.bgClass} ${meta.textClass} ${meta.borderClass} ${sizeClass} ${className}`}
      role="status"
      aria-label={`Status: ${meta.label}`}
    >
      {renderIcon()}
      <span>{meta.label}</span>
    </span>
  );
}
