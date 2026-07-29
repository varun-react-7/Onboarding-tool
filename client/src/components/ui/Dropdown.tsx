import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

interface Option {
  value: string;
  label: string;
}

interface DropdownProps {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  variant?: 'primary' | 'secondary';
}

export const Dropdown: React.FC<DropdownProps> = ({
  options,
  value,
  onChange,
  placeholder = 'Select option',
  className = ''
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  
  const selectedOption = options.find(opt => opt.value === value);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div 
      ref={dropdownRef} 
      className={`relative w-full min-w-[180px] dropdown-container ${className}`}
    >
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full py-3 px-5 bg-slate-900/60 backdrop-blur-md border rounded-[0.875rem] flex items-center justify-between cursor-pointer text-[0.95rem] font-semibold transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] outline-none text-left ${
          isOpen ? 'border-sky-400/50 shadow-[0_0_20px_rgba(14,165,233,0.15)]' : 'border-sky-500/20 shadow-none'
        } ${
          selectedOption?.label === 'Admin' ? 'text-amber-400' : 'text-slate-100'
        }`}
      >
        <span className="flex-1 whitespace-nowrap overflow-hidden text-ellipsis">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown 
          size={18} 
          className={`ml-3 transition-transform duration-300 ${isOpen ? 'rotate-180 text-sky-400' : 'rotate-0 text-slate-400'}`}
        />
      </button>

      {isOpen && (
        <div className="absolute top-[calc(100%+0.6rem)] left-0 right-0 z-[2000] bg-slate-900/95 backdrop-blur-2xl border border-sky-500/30 rounded-2xl p-2 max-h-[280px] overflow-y-auto shadow-[0_20px_50px_rgba(0,0,0,0.6),0_0_0_1px_rgba(14,165,233,0.1)] animate-[fadeIn_0.2s_cubic-bezier(0.4,0,0.2,1)] custom-scrollbar">
          {options.map((option) => (
            <div
              key={option.value}
              onClick={() => {
                onChange(option.value);
                setIsOpen(false);
              }}
              className={`py-3 px-4 rounded-[0.6rem] cursor-pointer flex items-center justify-between text-[0.95rem] transition-all duration-200 mb-[2px] hover:translate-x-1 ${
                option.label === 'Admin' ? 'text-amber-400' : 'text-slate-100'
              } ${
                value === option.value 
                  ? 'bg-sky-500/15 hover:bg-sky-500/25' 
                  : 'bg-transparent hover:bg-white/5'
              }`}
            >
              <span className={value === option.value ? 'font-bold' : 'font-medium'}>{option.label}</span>
              {value === option.value && (
                <div className="flex items-center justify-center bg-sky-400 rounded-full p-[2px]">
                  <Check size={12} color="#000" strokeWidth={4} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
