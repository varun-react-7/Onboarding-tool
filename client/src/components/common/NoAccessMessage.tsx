import React from 'react';
import { Lock } from 'lucide-react';

interface NoAccessMessageProps {
  title?: string;
  message?: string;
}

export const NoAccessMessage: React.FC<NoAccessMessageProps> = ({
  title = "Feature Disabled",
  message = "You don't have access to viewing in this place. Ask an admin to approve viewing by turning on the master switch."
}) => {
  return (
    <div className="h-full flex flex-col items-center justify-center p-8 text-center bg-slate-900/20 rounded-[2.5rem] border border-dashed border-white/10 m-8">
      <div className="w-20 h-20 rounded-full bg-red-500/10 flex items-center justify-center mb-6 text-red-500">
        <Lock size={40} />
      </div>
      <h2 className="text-white text-2xl mb-4 font-bold">{title}</h2>
      <p className="text-slate-400 max-w-[400px] leading-relaxed text-base">
        {message}
      </p>
      <button 
        onClick={() => window.history.back()}
        className="mt-8 py-3 px-6 rounded-[1.2rem] bg-white/5 border border-white/10 text-white cursor-pointer font-semibold hover:bg-white/10 transition-all duration-200"
      >
        Go Back
      </button>
    </div>
  );
};
