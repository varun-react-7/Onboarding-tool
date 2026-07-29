import { create } from 'zustand';
import type { ReactNode } from 'react';

interface ModalOptions {
  title?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  showCloseButton?: boolean;
  closeOnBackdropClick?: boolean;
  className?: string;
}

interface ModalState {
  isOpen: boolean;
  content: ReactNode | null;
  options: ModalOptions;
  openModal: (content: ReactNode, options?: ModalOptions) => void;
  closeModal: () => void;
}

export const useModalStore = create<ModalState>((set) => ({
  isOpen: false,
  content: null,
  options: {
    size: 'md',
    showCloseButton: true,
    closeOnBackdropClick: true,
  },
  openModal: (content, options = {}) => 
    set({ 
      isOpen: true, 
      content, 
      options: { 
        size: 'md',
        showCloseButton: true,
        closeOnBackdropClick: true,
        ...options 
      } 
    }),
  closeModal: () => set({ isOpen: false, content: null }),
}));
