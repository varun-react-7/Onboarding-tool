import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle2, AlertCircle, Info, Bell } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useModalStore } from '../../stores/modalStore';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const ModalScaffold: React.FC<{
  title?: string;
  description?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  icon?: React.ReactNode;
}> = ({ title, description, children, actions, icon }) => {
  return (
    <div className="flex flex-col gap-8">
      {(title || description || icon) && (
        <div className="flex items-center gap-6">
          {icon && (
            <div className="w-16 h-16 rounded-[1.75rem] bg-primary/10 flex items-center justify-center text-primary shrink-0 border border-primary/20 shadow-[inset_0_0_20px_rgba(14,165,233,0.05)]">
              {icon}
            </div>
          )}
          <div className="space-y-1">
            {title && <h3 className="text-2xl md:text-3xl font-black text-white tracking-tighter m-0">{title}</h3>}
            {description && <p className="text-slate-400 text-sm md:text-base font-medium m-0 leading-tight opacity-80">{description}</p>}
          </div>
        </div>
      )}
      <div className="relative">
        {children}
      </div>
      {actions && (
        <div className="flex gap-4 pt-4">
          {actions}
        </div>
      )}
    </div>
  );
};

export const ModalRoot: React.FC = () => {
  const { isOpen, content, options, closeModal } = useModalStore();

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) closeModal();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, closeModal]);

  const sizeClasses = {
    sm: 'max-w-md',
    md: 'max-w-2xl',
    lg: 'max-w-4xl',
    xl: 'max-w-6xl',
    full: 'max-w-[95vw] h-[90vh]',
  };

  const modalContent = (
    <AnimatePresence mode="wait">
      {isOpen && (
        <div className="fixed inset-0 z-[1000000] flex items-center justify-center p-4 md:p-10 overflow-x-hidden overflow-y-auto outline-none focus:outline-none">
          {/* Backdrop with extreme blur and dark overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={options.closeOnBackdropClick ? closeModal : undefined}
            className="fixed inset-0 bg-slate-950/90 backdrop-blur-3xl transition-all duration-300"
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            transition={{ 
              type: "spring",
              damping: 25,
              stiffness: 400,
              mass: 0.8
            }}
            className={cn(
              'relative w-full mx-auto z-[1000001] outline-none focus:outline-none',
              sizeClasses[options.size || 'md']
            )}
          >
            <div className={cn(
              "relative flex flex-col w-full glass rounded-[2.5rem] shadow-[0_35px_100px_-15px_rgba(0,0,0,0.6)] border border-white/10 overflow-hidden",
              options.className
            )}>
              {/* Decorative background glow */}
              <div className="absolute -top-24 -right-24 w-64 h-64 bg-primary/20 blur-[100px] rounded-full pointer-events-none" />
              <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-primary/10 blur-[100px] rounded-full pointer-events-none" />

              {/* Header */}
              {options.title && (
                <div className="px-12 pt-12 pb-4 pr-28">
                  <h3 className="text-3xl font-black text-white tracking-tight leading-none m-0">
                    {options.title}
                  </h3>
                </div>
              )}

              {/* Body */}
              <div className={cn(
                "relative flex-auto p-12 custom-scrollbar",
                !options.title && "pt-12"
              )}>

                {content}
              </div>

              {/* Close Button - Positioned to the right to avoid merging with content icons */}
              {options.showCloseButton && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeModal();
                  }}
                  className="absolute top-8 right-8 z-[100000] w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-300 active:scale-90 shadow-2xl border border-white/10 group backdrop-blur-xl bg-slate-900/60 text-white/60 cursor-pointer hover:bg-rose-500/10 hover:border-rose-500/30 hover:text-rose-500"
                  aria-label="Close modal"
                >
                  <X size={24} strokeWidth={2.5} className="group-hover:scale-110 transition-transform" />
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
};

export const useModal = () => {
  const { openModal, closeModal, isOpen } = useModalStore();
  
  const confirm = (props: {
    title: string;
    message: string;
    onConfirm: () => void;
    confirmText?: string;
    cancelText?: string;
    variant?: 'danger' | 'primary';
  }) => {
    openModal(
      <div className="flex flex-col items-center text-center gap-8">
        <div className="w-20 h-20 rounded-3xl bg-slate-800/50 flex items-center justify-center text-primary shadow-inner">
           <Bell size={40} className="animate-pulse" />
        </div>
        <div className="space-y-3">
          <h4 className="text-2xl font-bold text-white tracking-tight m-0">{props.title}</h4>
          <p className="text-slate-400 text-lg leading-relaxed max-w-sm m-0">{props.message}</p>
        </div>
        <div className="flex gap-4 w-full pt-4 justify-center">
          <button 
            onClick={closeModal} 
            className="px-10 py-4 rounded-2xl bg-white/5 text-white font-bold hover:bg-white/10 transition-all active:scale-95 border border-white/10 min-w-[140px]"
          >
            {props.cancelText || 'Cancel'}
          </button>
          <button
            onClick={() => {
              props.onConfirm();
              closeModal();
            }}
            className={cn(
              'px-10 py-4 rounded-2xl font-black transition-all active:scale-95 shadow-2xl min-w-[140px]',
              props.variant === 'danger' ? 'bg-rose-500 hover:bg-rose-400 text-white shadow-rose-500/20' : 'bg-primary hover:bg-primary/90 text-white shadow-primary/20'
            )}
          >
            {props.confirmText || 'Continue'}
          </button>
        </div>
      </div>,
      { size: 'sm', showCloseButton: false }
    );
  };

  const alert = (props: {
    title: string;
    message: string;
    variant?: 'success' | 'info' | 'error';
    onClose?: () => void;
  }) => {
    const variantConfig = {
      success: {
        icon: CheckCircle2,
        color: 'text-emerald-400',
        bg: 'bg-emerald-500/10',
        glow: 'shadow-emerald-500/20',
        btnBg: 'bg-emerald-500 hover:bg-emerald-400 text-black'
      },
      info: {
        icon: Info,
        color: 'text-blue-400',
        bg: 'bg-blue-500/10',
        glow: 'shadow-blue-500/20',
        btnBg: 'bg-blue-500 hover:bg-blue-400 text-white'
      },
      error: {
        icon: AlertCircle,
        color: 'text-rose-400',
        bg: 'bg-rose-500/10',
        glow: 'shadow-rose-500/20',
        btnBg: 'bg-rose-500 hover:bg-rose-400 text-white'
      }
    }[props.variant || 'info'];

    const Icon = variantConfig.icon;

    openModal(
      <div className="flex flex-col items-center text-center gap-10 py-4">
        {/* Animated Icon Circle */}
        <motion.div 
          initial={{ scale: 0, rotate: -20 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", damping: 15, stiffness: 200, delay: 0.1 }}
          className={cn("w-28 h-28 rounded-[2.5rem] flex items-center justify-center shadow-inner", variantConfig.bg, variantConfig.color)}
        >
          <Icon size={56} strokeWidth={2.5} />
        </motion.div>

        {/* Text Content */}
        <div className="space-y-4">
          <motion.h4 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="text-4xl font-black text-white tracking-tighter m-0"
          >
            {props.title}
          </motion.h4>
          <motion.p 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="text-slate-400 text-xl font-medium leading-relaxed max-w-sm m-0"
          >
            {props.message}
          </motion.p>
        </div>
        
        {/* Action Button */}
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.4 }}
          className="w-full"
        >
          <button
            onClick={() => {
              closeModal();
              props.onClose?.();
            }}
            className={cn(
              'w-full py-5 rounded-[1.75rem] font-black text-xl transition-all duration-300 active:scale-95 shadow-2xl uppercase letter-spacing-wide',
              variantConfig.btnBg,
              variantConfig.glow
            )}
          >
            Dismiss
          </button>
        </motion.div>
      </div>,
      { 
        size: 'sm',
        showCloseButton: false, // Cleaner look without the tiny X
        className: 'max-w-[480px]'
      }
    );
  };

  const prompt = (props: {
    title: string;
    description?: string;
    placeholder?: string;
    icon?: React.ReactNode;
    initialValue?: string;
    onConfirm: (value: string) => void;
    confirmText?: string;
    cancelText?: string;
  }) => {
    const PromptContent = () => {
      const [value, setValue] = React.useState(props.initialValue || '');
      
      return (
        <ModalScaffold
          title={props.title}
          description={props.description}
          icon={props.icon}
          actions={
            <>
              <button 
                onClick={closeModal} 
                className="flex-1 px-8 py-4 rounded-2xl bg-white/5 text-white font-bold hover:bg-white/10 transition-all active:scale-95 border border-white/10"
              >
                {props.cancelText || 'Cancel'}
              </button>
              <button
                disabled={!value.trim()}
                onClick={() => {
                  props.onConfirm(value);
                  closeModal();
                }}
                className="flex-1 px-8 py-4 rounded-2xl bg-primary hover:bg-primary/90 text-white font-black transition-all active:scale-95 shadow-2xl shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {props.confirmText || 'Continue'}
              </button>
            </>
          }
        >
          <input
            autoFocus
            type="text"
            className="w-full bg-slate-900/50 border border-white/10 rounded-2xl px-6 py-4 text-white text-lg outline-none focus:border-primary/50 transition-all placeholder:text-slate-600 shadow-inner"
            placeholder={props.placeholder || 'Type something...'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && value.trim()) {
                props.onConfirm(value);
                closeModal();
              }
            }}
          />
        </ModalScaffold>
      );
    };

    openModal(<PromptContent />, { size: 'sm' });
  };

  return { openModal, closeModal, isOpen, confirm, alert, prompt };
};
