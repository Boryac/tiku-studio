import { useId, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { updateAccountProfile, type AuthUser } from '../utils/api';
import { soundSynth } from '../utils/soundSynth';
import { containsEmoji, EMOJI_VALIDATION_MESSAGE, stripEmoji } from '../utils/emoji';

export function AccountProfileForm({ user, onUpdated }: {
  user: AuthUser;
  onUpdated: (user: AuthUser) => void;
}) {
  const inputId = useId();
  const [realName, setRealName] = useState(user.realName ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const changed = realName.trim() !== (user.realName ?? '');

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!changed || saving) return;
    if (containsEmoji(realName)) { setError(EMOJI_VALIDATION_MESSAGE); return; }
    setSaving(true);
    setError('');
    soundSynth.click();
    try {
      const updated = await updateAccountProfile(realName.trim());
      setRealName(updated.realName);
      onUpdated(updated);
      toast.success('账号资料已保存');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请稍后重试');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={save}
      className="px-4 py-3.5 rounded-[20px] flex flex-col gap-2.5"
      style={{ background: 'var(--borv-surface-subtle)', border: '1px solid var(--borv-glass-border)' }}
    >
      <label htmlFor={inputId} className="text-[13.5px] font-bold">真实姓名</label>
      <div className="flex items-center gap-2">
        <input
          id={inputId}
          type="text"
          autoComplete="name"
          maxLength={64}
          value={stripEmoji(realName)}
          disabled={saving}
          onChange={(event) => {
            if (containsEmoji(event.target.value)) { setError(EMOJI_VALIDATION_MESSAGE); return; }
            setRealName(event.target.value);
            setError('');
          }}
          placeholder="请输入真实姓名"
          aria-invalid={!!error}
          aria-describedby={`${inputId}-hint`}
          className="min-w-0 flex-1 h-11 px-3.5 rounded-full text-base sm:text-[13.5px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--borv-klein)] disabled:opacity-60"
          style={{ background: 'var(--borv-glass-strong)', color: 'var(--borv-ink)', border: '1px solid var(--borv-glass-border)' }}
        />
        <button
          type="submit"
          disabled={!changed || saving}
          className="h-11 px-4 rounded-full text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-transform disabled:opacity-50 disabled:cursor-default disabled:transform-none"
          style={{ background: 'var(--borv-klein)', color: '#FFFFFF' }}
        >
          {saving && <Loader2 size={14} className="animate-spin" />}
          {saving ? '保存中' : '保存'}
        </button>
      </div>
      <p id={`${inputId}-hint`} className="m-0 text-[11.5px] leading-relaxed" style={{ color: 'var(--borv-ink-secondary)' }}>
        用于后续学习功能中的个人身份信息，可随时修改或清空。
      </p>
      {error && <p role="alert" className="m-0 text-[12px]" style={{ color: 'var(--borv-coral-text)' }}>{error}</p>}
    </form>
  );
}
