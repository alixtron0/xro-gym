import { useState } from "react";
import { Lock, X } from "lucide-react";
import { api } from "../lib/api";

interface Props {
  title: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export function PasswordModal({ title, onSuccess, onCancel }: Props) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const ok = await api.verifyPassword(pin);
      if (ok) onSuccess();
      else setError("رمز عبور اشتباه است");
    } catch {
      setError("خطا در بررسی رمز عبور");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#0c1728] border border-[#192c4a] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#152642]">
          <div className="flex items-center gap-2 text-slate-100 font-bold text-sm">
            <Lock className="w-4 h-4 text-sky-600" />
            <span>ورود به {title}</span>
          </div>
          <button onClick={onCancel} className="p-1 rounded-lg hover:bg-[#132440] text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-4">
          <input
            type="password"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="رمز عبور را وارد کنید"
            className="w-full rounded-xl border border-[#1a2e4d] bg-[#0e1b30] px-4 py-3 text-center text-lg tracking-widest focus:bg-[#0c1728] focus:border-sky-500 focus:ring-2 focus:ring-sky-100 outline-none transition"
          />
          {error && <p className="text-xs text-rose-400 font-semibold text-center">{error}</p>}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold py-2.5 text-sm transition"
            >
              تایید
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="px-4 rounded-xl bg-[#132440] hover:bg-[#223b66] text-slate-200 text-sm font-medium"
            >
              انصراف
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
