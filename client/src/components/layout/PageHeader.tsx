import React from 'react';

interface Action {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
  permission?: string;
}

interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  actions?: Action[];
  breadcrumbs?: { label: string; onClick?: () => void; active?: boolean }[];
  className?: string;
}

import { ChevronRight } from 'lucide-react';
import { PermissionGate } from '../auth/PermissionGate';

export const PageHeader: React.FC<PageHeaderProps> = ({ 
  title, 
  description, 
  icon, 
  actions, 
  breadcrumbs,
  className = "" 
}) => {
  return (
    <div className={`mb-10 animate-fade-in ${className}`}>
      {/* Breadcrumbs */}
      {breadcrumbs && breadcrumbs.length > 0 && (
        <div className="flex items-center gap-2 mb-6 text-sm text-slate-500 font-medium">
          {breadcrumbs.map((crumb, index) => (
            <React.Fragment key={index}>
              <span 
                className={`transition-colors ${crumb.onClick && !crumb.active ? 'cursor-pointer hover:text-primary' : ''} ${crumb.active ? 'text-primary' : ''}`}
                onClick={crumb.onClick}
              >
                {crumb.label}
              </span>
              {index < breadcrumbs.length - 1 && <ChevronRight size={14} className="opacity-40" />}
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Main Header Area */}
      <div className="flex justify-between items-start flex-wrap gap-6">
        <div className="space-y-2">
          <h2 className="text-3xl font-black text-white tracking-tight flex items-center gap-3 m-0">
            {icon && <span className="text-primary">{icon}</span>}
            {title}
          </h2>
          {description && (
            <p className="text-slate-400 text-lg font-medium m-0 leading-relaxed max-w-2xl opacity-80">
              {description}
            </p>
          )}
        </div>

        {/* Actions */}
        {actions && actions.length > 0 && (
          <div className="flex gap-3 items-center">
            {actions.map((action, index) => {
              const button = (
                <button
                  key={index}
                  onClick={action.onClick}
                  className={`btn btn-${action.variant || 'primary'} flex items-center gap-2 px-6 py-3 font-bold`}
                >
                  {action.icon}
                  {action.label}
                </button>
              );

              if (action.permission) {
                return (
                  <PermissionGate key={index} permission={action.permission}>
                    {button}
                  </PermissionGate>
                );
              }

              return button;
            })}
          </div>
        )}
      </div>
    </div>
  );
};
