import React, { useState } from 'react';
import { Lock, Mail, Loader2, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuthStore } from '../../../stores/authStore';
import { useNavigate } from 'react-router-dom';

export const LoginView: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();

  const { signIn } = useAuthStore();

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      await signIn(email, password);
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'An error occurred during authentication');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div 
      className="min-h-screen flex items-center justify-center relative p-8 overflow-hidden bg-[radial-gradient(circle_at_50%_50%,#090d1f_0%,#020617_100%)]"
    >
      {/* Ambient background glows */}
      <div 
        className="absolute top-[20%] left-[20%] w-[450px] h-[450px] pointer-events-none z-0 blur-[80px] bg-[radial-gradient(circle,rgba(14,165,233,0.15)_0%,transparent_70%)]" 
      />
      <div 
        className="absolute bottom-[20%] right-[20%] w-[500px] h-[500px] pointer-events-none z-0 blur-[90px] bg-[radial-gradient(circle,rgba(139,92,246,0.15)_0%,transparent_70%)]" 
      />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: 'easeOut' }}
        className="w-full max-w-[460px] p-10 bg-slate-900/45 backdrop-blur-[24px] rounded-[1.75rem] border border-sky-500/20 shadow-2xl relative z-10"
      >
        <div className="text-center mb-14">
          <h1 className="text-4xl md:text-5xl font-black mb-2 tracking-tight bg-gradient-to-r from-white via-slate-300 to-slate-400 bg-clip-text text-transparent normal-case">
            Syntrix
          </h1>
          <p className="m-0 text-sm text-slate-500 font-medium">
            Enterprise AI Pipeline Management
          </p>
        </div>

        <form onSubmit={handleAuth} className="flex flex-col gap-7">
          <div className="flex flex-col gap-2.5">
            <label className="text-xs font-bold text-slate-400 tracking-wider uppercase">
              Email Address
            </label>
            <div className="relative">
              <Mail size={18} className="absolute left-5 top-1/2 -translate-y-1/2 text-primary opacity-80 pointer-events-none z-10" />
              <input
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full rounded-xl bg-slate-950/60 border border-sky-500/15 text-white placeholder-slate-500 text-sm focus:border-sky-400 focus:ring-4 focus:ring-sky-400/10 outline-none transition-all duration-200"
                style={{ padding: '1rem 1.25rem 1rem 3.5rem' }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="flex justify-between items-center">
              <label className="text-xs font-bold text-slate-400 tracking-wider uppercase">
                Password
              </label>
              <button type="button" className="bg-transparent border-none text-primary text-xs font-semibold hover:opacity-100 transition-opacity cursor-pointer opacity-90">
                Forgot?
              </button>
            </div>
            <div className="relative">
              <Lock size={18} className="absolute left-5 top-1/2 -translate-y-1/2 text-primary opacity-80 pointer-events-none z-10" />
              <input
                type={showPassword ? "text" : "password"}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-xl bg-slate-950/60 border border-sky-500/15 text-white placeholder-slate-500 text-sm focus:border-sky-400 focus:ring-4 focus:ring-sky-400/10 outline-none transition-all duration-200"
                style={{ padding: '1rem 3.5rem 1rem 3.5rem' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-5 top-1/2 -translate-y-1/2 bg-transparent border-none text-slate-600 hover:text-slate-400 transition-colors cursor-pointer flex items-center justify-center"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-3.5 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs md:text-sm text-center"
              >
                {error}
              </motion.div>
            )}
          </AnimatePresence>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-4 rounded-xl font-bold flex items-center justify-center gap-3 bg-gradient-to-r from-sky-400 to-blue-600 border-none text-white transition-all duration-300 hover:shadow-lg hover:shadow-sky-500/30 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer text-base"
          >
            {loading ? <Loader2 className="animate-spin" size={20} /> : (
              <>
                Sign In
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        <div className="mt-12 text-center pt-8">
          <p className="m-0 text-xs text-slate-600 font-medium">
            Secure access for authorized personnel only.
          </p>
        </div>
      </motion.div>
    </div>
  );
};
