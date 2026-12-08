'use client';
import { AlertCircle, AlertTriangle, Info } from 'lucide-react';
import type { ValidationIssue } from '@/domain/measurement/validation';

export function IssueMessages({ issues }: { issues: ValidationIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <>
      {issues.map((i) => (
        <p key={i.code + i.message} className={`field-msg ${i.severity}`} role={i.severity === 'error' ? 'alert' : undefined}>
          {i.severity === 'error' ? <AlertCircle size={14} /> : i.severity === 'warning' ? <AlertTriangle size={14} /> : <Info size={14} />}
          <span>{i.message}</span>
        </p>
      ))}
    </>
  );
}
