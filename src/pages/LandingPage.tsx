import { useState, useRef, useEffect } from 'react';
import { Heart, Upload, X, ChevronRight } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface LandingPageProps {
  onJoinEvent: (eventId: string, participantId: string) => void;
  onOpenAdmin: () => void;
}

export function LandingPage({ onJoinEvent, onOpenAdmin }: LandingPageProps) {
  const [name, setName] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'other' | ''>('');
  const [profileImage, setProfileImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isEditingImage, setIsEditingImage] = useState(false);
  const [imageZoom, setImageZoom] = useState(1.0);
  const [imageOffset, setImageOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const sourceImageRef = useRef<HTMLImageElement | null>(null);
  const lastTouchDistanceRef = useRef<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [adminCodeInput, setAdminCodeInput] = useState('');
  const [isCheckingAdminCode, setIsCheckingAdminCode] = useState(false);
  const [adminError, setAdminError] = useState('');

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setError('画像サイズは5MB以下にしてください。');
        return;
      }
      setProfileImage(file);
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);

      const img = new Image();
      img.onload = () => {
        sourceImageRef.current = img;
        setImageZoom(1.0);
        setImageOffset({ x: 0, y: 0 });
        setIsEditingImage(true);
        setTimeout(() => drawImageToCanvas(), 100);
      };
      img.src = url;
      setError('');
    }
  };

  const drawImageToCanvas = () => {
    const canvas = canvasRef.current;
    const img = sourceImageRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = Math.min(300, window.innerWidth * 0.8);
    canvas.width = size;
    canvas.height = size;

    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();

    const imageAspect = img.width / img.height;
    const containerAspect = 1;

    let coverWidth: number;
    let coverHeight: number;

    if (imageAspect > containerAspect) {
      coverHeight = size;
      coverWidth = size * imageAspect;
    } else {
      coverWidth = size;
      coverHeight = size / imageAspect;
    }

    const scaledWidth = coverWidth * imageZoom;
    const scaledHeight = coverHeight * imageZoom;

    const centerX = (size - scaledWidth) / 2;
    const centerY = (size - scaledHeight) / 2;

    const finalX = centerX + imageOffset.x;
    const finalY = centerY + imageOffset.y;

    ctx.drawImage(img, finalX, finalY, scaledWidth, scaledHeight);
    ctx.restore();
  };

  useEffect(() => {
    if (isEditingImage && sourceImageRef.current) {
      drawImageToCanvas();
    }
  }, [imageZoom, imageOffset, isEditingImage]);

  const handleStart = (clientX: number, clientY: number) => {
    if (!isEditingImage || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setIsDragging(true);
    setDragStart({
      x: clientX - rect.left - imageOffset.x,
      y: clientY - rect.top - imageOffset.y,
    });
  };

  const handleMove = (clientX: number, clientY: number) => {
    if (!isDragging || !isEditingImage || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const containerSize = rect.width;

    const maxOffset = (containerSize * 0.5) * imageZoom;

    const newX = (clientX - rect.left) - dragStart.x;
    const newY = (clientY - rect.top) - dragStart.y;

    setImageOffset({
      x: Math.max(-maxOffset, Math.min(maxOffset, newX)),
      y: Math.max(-maxOffset, Math.min(maxOffset, newY)),
    });
  };

  const handleEnd = () => {
    setIsDragging(false);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    handleStart(e.clientX, e.clientY);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging) {
      e.preventDefault();
      handleMove(e.clientX, e.clientY);
    }
  };

  const handleMouseUp = () => {
    handleEnd();
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      handleStart(touch.clientX, touch.clientY);
      lastTouchDistanceRef.current = null;
    } else if (e.touches.length === 2) {
      const touch1 = e.touches[0];
      const touch2 = e.touches[1];
      const distance = Math.hypot(
        touch2.clientX - touch1.clientX,
        touch2.clientY - touch1.clientY
      );
      lastTouchDistanceRef.current = distance;
      setIsDragging(false);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    e.preventDefault();
    if (e.touches.length === 1 && !lastTouchDistanceRef.current) {
      const touch = e.touches[0];
      handleMove(touch.clientX, touch.clientY);
    } else if (e.touches.length === 2) {
      const touch1 = e.touches[0];
      const touch2 = e.touches[1];
      const distance = Math.hypot(
        touch2.clientX - touch1.clientX,
        touch2.clientY - touch1.clientY
      );

      if (lastTouchDistanceRef.current !== null) {
        const scaleChange = distance / lastTouchDistanceRef.current;
        setImageZoom(prev => {
          const newZoom = prev * scaleChange;
          return Math.max(0.5, Math.min(3.0, newZoom));
        });
      }
      lastTouchDistanceRef.current = distance;
    }
  };

  const handleTouchEnd = () => {
    handleEnd();
    lastTouchDistanceRef.current = null;
  };

  const handleConfirmImage = () => {
    const canvas = canvasRef.current;
    if (!canvas || !profileImage) return;

    const outputCanvas = document.createElement('canvas');
    const outputCtx = outputCanvas.getContext('2d');
    if (!outputCtx) return;

    const outputSize = 400;
    outputCanvas.width = outputSize;
    outputCanvas.height = outputSize;

    outputCtx.save();
    outputCtx.beginPath();
    outputCtx.arc(outputSize / 2, outputSize / 2, outputSize / 2, 0, Math.PI * 2);
    outputCtx.clip();

    const img = sourceImageRef.current;
    if (img) {
      const imageAspect = img.width / img.height;
      const containerAspect = 1;

      let coverWidth: number;
      let coverHeight: number;

      if (imageAspect > containerAspect) {
        coverHeight = outputSize;
        coverWidth = outputSize * imageAspect;
      } else {
        coverWidth = outputSize;
        coverHeight = outputSize / imageAspect;
      }

      const scaledWidth = coverWidth * imageZoom;
      const scaledHeight = coverHeight * imageZoom;

      const centerX = (outputSize - scaledWidth) / 2;
      const centerY = (outputSize - scaledHeight) / 2;

      const displaySize = canvas.width;
      const ratio = outputSize / displaySize;

      const finalX = centerX + (imageOffset.x * ratio);
      const finalY = centerY + (imageOffset.y * ratio);

      outputCtx.drawImage(img, finalX, finalY, scaledWidth, scaledHeight);
    }

    outputCtx.restore();

    outputCanvas.toBlob((blob) => {
      if (blob) {
        const file = new File([blob], profileImage.name, { type: 'image/png' });
        setProfileImage(file);
        const newUrl = URL.createObjectURL(blob);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(newUrl);
        setIsEditingImage(false);
        setImageZoom(1.0);
        setImageOffset({ x: 0, y: 0 });
      }
    }, 'image/png', 0.95);
  };

  const handleRemoveImage = () => {
    setProfileImage(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
  };

  const handleAdminCodeSubmit = async () => {
    if (!adminCodeInput.trim()) {
      setAdminError('管理者コードを入力してください。');
      return;
    }

    setIsCheckingAdminCode(true);
    setAdminError('');

    try {
      const { data: events, error } = await supabase
        .from('events')
        .select('id, admin_code')
        .eq('is_active', true);

      if (error) throw error;

      const matchingEvent = events?.find(
        event => event.admin_code && event.admin_code.trim() === adminCodeInput.trim()
      );

      if (!matchingEvent) {
        setAdminError('管理者コードが正しくありません。');
        setIsCheckingAdminCode(false);
        return;
      }

      setShowAdminModal(false);
      setAdminCodeInput('');
      onOpenAdmin();
    } catch (err: any) {
      console.error('Error checking admin code:', err);
      setAdminError('エラーが発生しました。もう一度お試しください。');
    } finally {
      setIsCheckingAdminCode(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      if (!accessCode.trim()) {
        setError('イベントコードを入力してください。');
        setIsLoading(false);
        return;
      }

      if (!gender) {
        setError('性別を選択してください。');
        setIsLoading(false);
        return;
      }

      const { data: event, error: eventError } = await supabase
        .from('events')
        .select('*')
        .eq('access_code', accessCode.trim().toUpperCase())
        .eq('is_active', true)
        .maybeSingle();

      if (eventError) throw eventError;
      if (!event) {
        setError('イベントコードが正しくないか、イベントがアクティブではありません。');
        setIsLoading(false);
        return;
      }

      let imageUrl = null;

      if (profileImage) {
        const fileExt = profileImage.name.split('.').pop();
        const fileName = `${Math.random().toString(36).substring(2)}_${Date.now()}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from('profile-images')
          .upload(fileName, profileImage);

        if (uploadError) {
          console.error('Upload error:', uploadError);
        } else {
          const { data: urlData } = supabase.storage
            .from('profile-images')
            .getPublicUrl(fileName);
          imageUrl = urlData.publicUrl;
        }
      }

      const { data: participant, error: participantError } = await supabase
        .from('participants')
        .insert({
          event_id: event.id,
          name: name.trim(),
          profile_image_url: imageUrl,
          gender: gender,
        })
        .select()
        .single();

      if (participantError) throw participantError;

      onJoinEvent(event.id, participant.id);
    } catch (err) {
      console.error('Error joining event:', err);
      setError('参加に失敗しました。もう一度お試しください。');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-mesh flex items-center justify-center p-4 relative overflow-hidden">
      {/* Ambient Background Elements */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-purple-600/20 rounded-full blur-[100px] animate-blob" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-indigo-600/20 rounded-full blur-[100px] animate-blob animation-delay-2000" />

      <div className="max-w-md w-full relative z-10 animate-fade-in-up">
        {/* Header Section */}
        <div className="text-center mb-10">
          <div className="flex items-center justify-center gap-4 mb-6">
            {/* Groom Photo */}
            <div className="w-16 h-16 rounded-full p-0.5 bg-gradient-to-br from-cyan-400 to-blue-500 shadow-lg shadow-cyan-500/20">
              <div className="w-full h-full rounded-full overflow-hidden border-2 border-slate-900">
                <img
                  src="/groom-default.jpg"
                  alt="Groom"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = 'none';
                  }}
                />
              </div>
            </div>

            {/* Heart Icon */}
            <div className="relative">
              <div className="absolute inset-0 bg-pink-500/30 blur-xl rounded-full" />
              <Heart className="w-8 h-8 text-pink-500 fill-pink-500 relative z-10 animate-pulse" />
            </div>

            {/* Bride Photo */}
            <div className="w-16 h-16 rounded-full p-0.5 bg-gradient-to-br from-pink-400 to-rose-500 shadow-lg shadow-pink-500/20">
              <div className="w-full h-full rounded-full overflow-hidden border-2 border-slate-900">
                <img
                  src="/bride-default.jpg"
                  alt="Bride"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = 'none';
                  }}
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-lg sm:text-xl font-bold mb-2 tracking-widest uppercase flex items-center justify-center gap-2" style={{
              textShadow: '0 0 12px rgba(127, 249, 255, 0.7), 0 0 25px rgba(255, 125, 233, 0.5)',
            }}>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-sky-200" style={{
                textShadow: '0 0 12px rgba(103, 232, 249, 0.6), 0 0 25px rgba(103, 232, 249, 0.4)'
              }}>あいしょう</span>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-fuchsia-300 via-pink-300 to-rose-400" style={{
                textShadow: '0 0 25px rgba(255, 125, 233, 0.7), 0 0 45px rgba(255, 125, 233, 0.4)'
              }}>しんだん</span>
            </p>
            <h1 className="text-5xl font-bold tracking-tight text-white drop-shadow-lg">
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-sky-200" style={{
                textShadow: '0 0 25px rgba(127, 249, 255, 0.7), 0 0 45px rgba(127, 249, 255, 0.4)'
              }}>
                AI-Show
              </span>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-fuchsia-300 via-pink-300 to-rose-400 ml-2" style={{
                textShadow: '0 0 25px rgba(255, 125, 233, 0.7), 0 0 45px rgba(255, 125, 233, 0.4)'
              }}>
                診断
              </span>
            </h1>
          </div>
        </div>

        {/* Main Card */}
        <div className="glass-card rounded-3xl p-8 relative overflow-hidden">
          <form onSubmit={handleJoin} className="space-y-6">
            {/* Access Code */}
            <div className="space-y-2">
              <label htmlFor="accessCode" className="text-sm font-medium text-slate-300 ml-1">
                イベントコード <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                id="accessCode"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                className="glass-input w-full px-4 py-3.5 rounded-xl text-white placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/50"
                placeholder="ABC12345"
                autoComplete="off"
                required
              />
            </div>

            {/* Name */}
            <div className="space-y-2">
              <label htmlFor="name" className="text-sm font-medium text-slate-300 ml-1">
                お名前 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="glass-input w-full px-4 py-3.5 rounded-xl text-white placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/50"
                placeholder="ニックネーム可"
                required
              />
            </div>

            {/* Gender */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-300 ml-1">
                性別 <span className="text-red-500">*</span> <span className="text-xs text-slate-500 font-normal">(結果公開時は非表示)</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { value: 'male', label: '男性', color: 'cyan' },
                  { value: 'female', label: '女性', color: 'pink' },
                  { value: 'other', label: '無回答', color: 'slate' }
                ].map((option) => {
                  const isSelected = gender === option.value;
                  let buttonClass = "relative flex items-center justify-center px-4 py-3 rounded-xl cursor-pointer transition-all duration-300 border ";

                  if (option.value === 'male') {
                    buttonClass += isSelected
                      ? "bg-cyan-500/40 border-cyan-400 shadow-[0_0_15px_rgba(0,0,0,0.3)] scale-105"
                      : "bg-cyan-500/10 border-cyan-500/20 hover:bg-cyan-500/20 opacity-80 hover:opacity-100";
                  } else if (option.value === 'female') {
                    buttonClass += isSelected
                      ? "bg-pink-500/40 border-pink-400 shadow-[0_0_15px_rgba(0,0,0,0.3)] scale-105"
                      : "bg-pink-500/10 border-pink-500/20 hover:bg-pink-500/20 opacity-80 hover:opacity-100";
                  } else {
                    buttonClass += isSelected
                      ? "bg-slate-500/40 border-slate-400 shadow-[0_0_15px_rgba(0,0,0,0.3)] scale-105"
                      : "bg-slate-500/10 border-slate-500/20 hover:bg-slate-500/20 opacity-80 hover:opacity-100";
                  }

                  return (
                    <label
                      key={option.value}
                      className={buttonClass}
                    >
                      <input
                        type="radio"
                        name="gender"
                        value={option.value}
                        checked={gender === option.value}
                        onChange={(e) => setGender(e.target.value as any)}
                        className="sr-only"
                      />
                      <span className={`
                      text-sm font-semibold transition-colors
                      ${gender === option.value ? 'text-white' : 'text-slate-400'}
                    `}>
                        {option.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Profile Image */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-300 ml-1">
                プロフィール画像 <span className="text-xs text-slate-500 font-normal">(任意)</span>
              </label>

              {!previewUrl ? (
                <label className="
                  flex flex-col items-center justify-center w-full h-40 
                  border-2 border-dashed border-slate-600 rounded-2xl 
                  cursor-pointer hover:border-indigo-400 hover:bg-indigo-500/5 
                  transition-all duration-300 group
                ">
                  <div className="p-3 rounded-full bg-slate-800/50 group-hover:bg-indigo-500/20 transition-colors mb-3">
                    <Upload className="w-6 h-6 text-slate-400 group-hover:text-indigo-400" />
                  </div>
                  <span className="text-sm text-slate-400 group-hover:text-indigo-300">画像をアップロード</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageSelect}
                    className="hidden"
                  />
                </label>
              ) : isEditingImage ? (
                <div className="space-y-4 bg-slate-900/50 rounded-2xl p-4 border border-slate-700">
                  <p className="text-xs text-slate-400 text-center">
                    ドラッグで移動 • ピンチ/スライダーで拡大
                  </p>

                  <div
                    ref={containerRef}
                    className="relative mx-auto rounded-full shadow-2xl cursor-move touch-none overflow-hidden border-4 border-indigo-500/30"
                    style={{
                      width: '200px',
                      height: '200px',
                    }}
                    onMouseDown={handleMouseDown}
                    onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp}
                    onMouseLeave={handleMouseUp}
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                  >
                    <canvas
                      ref={canvasRef}
                      className="w-full h-full"
                      style={{ display: 'block' }}
                    />
                  </div>

                  <div className="px-4">
                    <input
                      type="range"
                      min="0.5"
                      max="3.0"
                      step="0.05"
                      value={imageZoom}
                      onChange={(e) => setImageZoom(Number(e.target.value))}
                      className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmImage}
                    className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-semibold transition-colors"
                  >
                    決定する
                  </button>
                </div>
              ) : (
                <div className="relative w-32 h-32 mx-auto">
                  <div className="w-full h-full rounded-full overflow-hidden border-4 border-indigo-500/30 shadow-xl">
                    <img src={previewUrl} alt="Preview" className="w-full h-full object-cover" />
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    className="absolute -top-1 -right-1 p-1.5 bg-red-500 text-white rounded-full shadow-lg hover:bg-red-600 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="
                w-full btn-primary py-4 rounded-xl text-white font-bold text-lg
                flex items-center justify-center gap-2 group
                disabled:opacity-50 disabled:cursor-not-allowed
              "
            >
              {isLoading ? (
                <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  参加する
                  <ChevronRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                </>
              )}
            </button>
          </form>

          {/* Error Message */}
          {error && (
            <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-200 text-sm text-center animate-fade-in-up">
              {error}
            </div>
          )}
        </div>

        {/* Admin Link */}
        <div className="mt-8 text-center">
          <button
            onClick={() => setShowAdminModal(true)}
            className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
          >
            管理者はこちら
          </button>
        </div>
      </div>

      {/* Admin Modal */}
      {showAdminModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in-up">
          <div className="glass-card w-full max-w-sm p-6 rounded-2xl relative">
            <button
              onClick={() => setShowAdminModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-lg font-bold text-white mb-4">管理者ログイン</h3>

            <div className="space-y-4">
              <input
                type="password"
                value={adminCodeInput}
                onChange={(e) => setAdminCodeInput(e.target.value)}
                className="glass-input w-full px-4 py-3 rounded-xl text-white placeholder-slate-500"
                placeholder="管理者コード"
              />

              {adminError && (
                <p className="text-xs text-red-400">{adminError}</p>
              )}

              <button
                onClick={handleAdminCodeSubmit}
                disabled={isCheckingAdminCode}
                className="w-full btn-primary py-3 rounded-xl text-white font-semibold"
              >
                {isCheckingAdminCode ? '確認中...' : 'ログイン'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
