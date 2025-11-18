import { useState, useRef, useEffect } from 'react';
import { Heart, Users, Upload, X } from 'lucide-react';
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
      
      // 画像を読み込んで編集モードに
      const img = new Image();
      img.onload = () => {
        sourceImageRef.current = img;
        setImageZoom(1.0);
        setImageOffset({ x: 0, y: 0 });
        setIsEditingImage(true);
        // 初回描画
        setTimeout(() => drawImageToCanvas(), 100);
      };
      img.src = url;
      setError('');
    }
  };

  // Canvasに画像を描画する関数
  const drawImageToCanvas = () => {
    const canvas = canvasRef.current;
    const img = sourceImageRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = Math.min(300, window.innerWidth * 0.8);
    canvas.width = size;
    canvas.height = size;

    // クリア
    ctx.clearRect(0, 0, size, size);

    // 円形クリッピング
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();

    // 画像のアスペクト比を計算
    const imageAspect = img.width / img.height;
    const containerAspect = 1; // 円なので1:1

    // object-fit: cover のロジック
    let coverWidth: number;
    let coverHeight: number;

    if (imageAspect > containerAspect) {
      coverHeight = size;
      coverWidth = size * imageAspect;
    } else {
      coverWidth = size;
      coverHeight = size / imageAspect;
    }

    // ズームを適用
    const scaledWidth = coverWidth * imageZoom;
    const scaledHeight = coverHeight * imageZoom;

    // 中央位置を計算
    const centerX = (size - scaledWidth) / 2;
    const centerY = (size - scaledHeight) / 2;

    // オフセットを適用
    const finalX = centerX + imageOffset.x;
    const finalY = centerY + imageOffset.y;

    // 画像を描画
    ctx.drawImage(img, finalX, finalY, scaledWidth, scaledHeight);
    ctx.restore();
  };

  // ズームまたはオフセットが変更されたときに再描画
  useEffect(() => {
    if (isEditingImage && sourceImageRef.current) {
      drawImageToCanvas();
    }
  }, [imageZoom, imageOffset, isEditingImage]);

  // ドラッグ開始
  const handleStart = (clientX: number, clientY: number) => {
    if (!isEditingImage || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setIsDragging(true);
    setDragStart({
      x: clientX - rect.left - imageOffset.x,
      y: clientY - rect.top - imageOffset.y,
    });
  };

  // ドラッグ中
  const handleMove = (clientX: number, clientY: number) => {
    if (!isDragging || !isEditingImage || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const containerSize = rect.width;
    
    // ズームが大きいほど移動範囲を広げる
    const maxOffset = (containerSize * 0.5) * imageZoom;

    const newX = (clientX - rect.left) - dragStart.x;
    const newY = (clientY - rect.top) - dragStart.y;

    setImageOffset({
      x: Math.max(-maxOffset, Math.min(maxOffset, newX)),
      y: Math.max(-maxOffset, Math.min(maxOffset, newY)),
    });
  };

  // ドラッグ終了
  const handleEnd = () => {
    setIsDragging(false);
  };

  // マウスイベント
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

  // タッチイベント（携帯対応）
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

  // 決定ボタン: canvasから直接画像を取得
  const handleConfirmImage = () => {
    const canvas = canvasRef.current;
    if (!canvas || !profileImage) return;

    // 高解像度のcanvasを作成（400x400）
    const outputCanvas = document.createElement('canvas');
    const outputCtx = outputCanvas.getContext('2d');
    if (!outputCtx) return;

    const outputSize = 400;
    outputCanvas.width = outputSize;
    outputCanvas.height = outputSize;

    // 表示canvasの内容を高解像度canvasに拡大描画
    outputCtx.save();
    outputCtx.beginPath();
    outputCtx.arc(outputSize / 2, outputSize / 2, outputSize / 2, 0, Math.PI * 2);
    outputCtx.clip();

    // 元の画像を高解像度で再描画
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
      
      // 表示サイズから出力サイズへの変換比率
      const displaySize = canvas.width;
      const ratio = outputSize / displaySize;
      
      const finalX = centerX + (imageOffset.x * ratio);
      const finalY = centerY + (imageOffset.y * ratio);

      outputCtx.drawImage(img, finalX, finalY, scaledWidth, scaledHeight);
    }
    
    outputCtx.restore();

    // Blobに変換して保存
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
      // 全てのイベントを取得して、admin_codeが一致するものを探す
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

      // コードが正しければ管理者ページに遷移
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
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4 relative overflow-hidden cyber-grid">
      {/* 近未来的な背景要素 */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {/* グリッドパターン */}
        <div className="absolute inset-0 opacity-20" style={{
          backgroundImage: `
            linear-gradient(rgba(0, 255, 255, 0.1) 1px, transparent 1px),
            linear-gradient(90deg, rgba(0, 255, 255, 0.1) 1px, transparent 1px)
          `,
          backgroundSize: '50px 50px'
        }}></div>
        
        {/* ネオングロー効果 */}
        <div className="absolute top-20 left-10 w-96 h-96 bg-cyan-500 rounded-full mix-blend-screen filter blur-3xl opacity-20 animate-blob"></div>
        <div className="absolute top-40 right-10 w-96 h-96 bg-fuchsia-500 rounded-full mix-blend-screen filter blur-3xl opacity-20 animate-blob animation-delay-2000"></div>
        <div className="absolute -bottom-20 left-1/2 w-96 h-96 bg-purple-500 rounded-full mix-blend-screen filter blur-3xl opacity-20 animate-blob animation-delay-4000"></div>
        
        {/* スキャンライン効果 */}
        <div className="absolute inset-0 pointer-events-none" style={{
          background: 'linear-gradient(transparent 50%, rgba(0, 255, 255, 0.03) 50%)',
          backgroundSize: '100% 4px',
          animation: 'scanline 8s linear infinite'
        }}></div>
      </div>
      
      <div className="max-w-md w-full relative z-10">
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-3 sm:gap-4 mb-6">
            {/* 新郎の写真（デフォルト画像を使用） */}
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden shadow-2xl relative" style={{
              border: '3px solid rgba(0, 255, 255, 0.6)',
              boxShadow: '0 0 20px rgba(0, 255, 255, 0.4), inset 0 0 15px rgba(0, 255, 255, 0.1)'
            }}>
              <img
                src="/groom-default.jpg"
                alt="新郎"
                className="w-full h-full object-cover"
                style={{
                  objectFit: 'cover',
                  objectPosition: 'center',
                }}
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  target.style.display = 'none';
                  const parent = target.parentElement;
                  if (parent && !parent.querySelector('.placeholder')) {
                    const placeholder = document.createElement('div');
                    placeholder.className = 'placeholder w-full h-full bg-slate-700/50 flex items-center justify-center';
                    placeholder.innerHTML = '<span class="text-cyan-400/50 text-xs">新郎</span>';
                    parent.appendChild(placeholder);
                  }
                }}
              />
              <div className="absolute inset-0 rounded-full animate-pulse opacity-20" style={{
                background: 'radial-gradient(circle, rgba(0, 255, 255, 0.5) 0%, transparent 70%)'
              }}></div>
            </div>
            
            {/* ハートマーク（小さく） */}
            <div className="inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 bg-gradient-to-br from-cyan-400 via-fuchsia-500 to-purple-500 rounded-full shadow-2xl transform hover:scale-110 transition-transform duration-300 relative" style={{
              boxShadow: '0 0 20px rgba(0, 255, 255, 0.5), 0 0 40px rgba(255, 0, 255, 0.3), inset 0 0 15px rgba(0, 255, 255, 0.2)'
            }}>
              <Heart className="w-7 h-7 sm:w-8 sm:h-8 text-white fill-current drop-shadow-lg" />
              <div className="absolute inset-0 rounded-full animate-ping opacity-20" style={{
                background: 'radial-gradient(circle, rgba(0, 255, 255, 0.5) 0%, transparent 70%)'
              }}></div>
            </div>
            
            {/* 新婦の写真（デフォルト画像を使用） */}
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden shadow-2xl relative" style={{
              border: '3px solid rgba(255, 0, 255, 0.6)',
              boxShadow: '0 0 20px rgba(255, 0, 255, 0.4), inset 0 0 15px rgba(255, 0, 255, 0.1)'
            }}>
              <img
                src="/bride-default.jpg"
                alt="新婦"
                className="w-full h-full object-cover"
                style={{
                  objectFit: 'cover',
                  objectPosition: 'center',
                }}
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  target.style.display = 'none';
                  const parent = target.parentElement;
                  if (parent && !parent.querySelector('.placeholder')) {
                    const placeholder = document.createElement('div');
                    placeholder.className = 'placeholder w-full h-full bg-slate-700/50 flex items-center justify-center';
                    placeholder.innerHTML = '<span class="text-fuchsia-400/50 text-xs">新婦</span>';
                    parent.appendChild(placeholder);
                  }
                }}
              />
              <div className="absolute inset-0 rounded-full animate-pulse opacity-20" style={{
                background: 'radial-gradient(circle, rgba(255, 0, 255, 0.5) 0%, transparent 70%)'
              }}></div>
            </div>
          </div>
          <div className="mb-4">
            <p className="text-xs sm:text-sm font-bold mb-2 tracking-widest uppercase flex items-center justify-center gap-1" style={{
              textShadow: '0 0 12px rgba(127, 249, 255, 0.7), 0 0 25px rgba(255, 125, 233, 0.5)',
            }}>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-sky-200" style={{
                textShadow: '0 0 12px rgba(103, 232, 249, 0.6), 0 0 25px rgba(103, 232, 249, 0.4)'
              }}>あいしょう</span>
              <span style={{ color: '#BF0D6E' }}>しんだん</span>
            </p>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-black mb-3" style={{
              letterSpacing: '0.05em'
            }}>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-sky-200 to-blue-400" style={{
                textShadow: '0 0 25px rgba(127, 249, 255, 0.7), 0 0 45px rgba(127, 249, 255, 0.4)'
              }}>
                AI-Show
              </span>{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-fuchsia-300 via-pink-300 to-rose-400" style={{
                textShadow: '0 0 25px rgba(255, 125, 233, 0.7), 0 0 45px rgba(255, 125, 233, 0.4)'
              }}>
                診断
              </span>
          </h1>
          </div>
        </div>

        <div className="glass-morphism rounded-3xl p-6 sm:p-8 md:p-10 relative overflow-hidden" style={{
          background: 'rgba(15, 23, 42, 0.7)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(0, 255, 255, 0.2)',
          boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.5), inset 0 0 20px rgba(0, 255, 255, 0.1)'
        }}>
          <form onSubmit={handleJoin} className="space-y-5 sm:space-y-6">
            <div>
              <label htmlFor="accessCode" className="block text-sm font-semibold text-cyan-300 mb-2" style={{
                textShadow: '0 0 5px rgba(0, 255, 255, 0.5)'
              }}>
                イベントコード <span className="text-fuchsia-400">*</span>
              </label>
              <input
                type="text"
                id="accessCode"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                className="w-full px-4 py-3 border-2 rounded-xl font-mono transition-all bg-slate-800/50 backdrop-blur-sm text-cyan-100 placeholder-cyan-500/50 focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400"
                style={{
                  borderColor: 'rgba(0, 255, 255, 0.3)',
                  boxShadow: '0 0 10px rgba(0, 255, 255, 0.1), inset 0 0 10px rgba(0, 255, 255, 0.05)'
                }}
                placeholder="例: ABC12345"
                autoComplete="off"
                required
              />
            </div>

            <div>
              <label htmlFor="name" className="block text-sm font-semibold text-cyan-300 mb-2" style={{
                textShadow: '0 0 5px rgba(0, 255, 255, 0.5)'
              }}>
                お名前（ニックネーム可） <span className="text-fuchsia-400">*</span>
              </label>
              <input
                type="text"
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-3 border-2 rounded-xl transition-all bg-slate-800/50 backdrop-blur-sm text-cyan-100 placeholder-cyan-500/50 focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400"
                style={{
                  borderColor: 'rgba(0, 255, 255, 0.3)',
                  boxShadow: '0 0 10px rgba(0, 255, 255, 0.1), inset 0 0 10px rgba(0, 255, 255, 0.05)'
                }}
                placeholder="例: たろう"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-cyan-300 mb-2" style={{
                textShadow: '0 0 5px rgba(0, 255, 255, 0.5)'
              }}>
                性別（マッチング結果の公開時には表示されません） <span className="text-fuchsia-400">*</span>
              </label>
              <div className="grid grid-cols-3 gap-3">
                <label className={`flex items-center justify-center px-4 py-3 border-2 rounded-xl cursor-pointer transition-all shadow-sm hover:shadow-lg relative overflow-hidden ${gender === 'male' ? 'border-cyan-400 bg-cyan-500/20' : 'border-cyan-500/30 bg-slate-800/30'}`}
                  style={gender === 'male' ? {
                    boxShadow: '0 0 15px rgba(0, 255, 255, 0.4), inset 0 0 10px rgba(0, 255, 255, 0.1)'
                  } : {
                    boxShadow: '0 0 5px rgba(0, 255, 255, 0.2)'
                  }}
                  onMouseEnter={(e) => {
                    if (gender !== 'male') {
                      e.currentTarget.style.boxShadow = '0 0 10px rgba(0, 255, 255, 0.3)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (gender !== 'male') {
                      e.currentTarget.style.boxShadow = '0 0 5px rgba(0, 255, 255, 0.2)';
                    }
                  }}>
                  <input
                    type="radio"
                    name="gender"
                    value="male"
                    checked={gender === 'male'}
                    onChange={(e) => setGender(e.target.value as 'male' | 'female' | 'other')}
                    className="sr-only"
                  />
                  <span className={`text-sm font-semibold ${gender === 'male' ? 'text-cyan-300' : 'text-cyan-400/70'}`}
                    style={gender === 'male' ? {
                      textShadow: '0 0 10px rgba(0, 255, 255, 0.8)'
                    } : {}}>
                    男
                  </span>
                </label>
                <label className={`flex items-center justify-center px-4 py-3 border-2 rounded-xl cursor-pointer transition-all shadow-sm hover:shadow-lg relative overflow-hidden ${gender === 'female' ? 'border-fuchsia-400 bg-fuchsia-500/20' : 'border-fuchsia-500/30 bg-slate-800/30'}`}
                  style={gender === 'female' ? {
                    boxShadow: '0 0 15px rgba(255, 0, 255, 0.4), inset 0 0 10px rgba(255, 0, 255, 0.1)'
                  } : {
                    boxShadow: '0 0 5px rgba(255, 0, 255, 0.2)'
                  }}
                  onMouseEnter={(e) => {
                    if (gender !== 'female') {
                      e.currentTarget.style.boxShadow = '0 0 10px rgba(255, 0, 255, 0.3)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (gender !== 'female') {
                      e.currentTarget.style.boxShadow = '0 0 5px rgba(255, 0, 255, 0.2)';
                    }
                  }}>
                  <input
                    type="radio"
                    name="gender"
                    value="female"
                    checked={gender === 'female'}
                    onChange={(e) => setGender(e.target.value as 'male' | 'female' | 'other')}
                    className="sr-only"
                  />
                  <span className={`text-sm font-semibold ${gender === 'female' ? 'text-fuchsia-300' : 'text-fuchsia-400/70'}`}
                    style={gender === 'female' ? {
                      textShadow: '0 0 10px rgba(255, 0, 255, 0.8)'
                    } : {}}>
                    女
                  </span>
                </label>
                <label className={`flex items-center justify-center px-4 py-3 border-2 rounded-xl cursor-pointer transition-all shadow-sm hover:shadow-lg relative overflow-hidden ${gender === 'other' ? 'border-purple-400 bg-purple-500/20' : 'border-purple-500/30 bg-slate-800/30'}`}
                  style={gender === 'other' ? {
                    boxShadow: '0 0 15px rgba(168, 85, 247, 0.4), inset 0 0 10px rgba(168, 85, 247, 0.1)'
                  } : {
                    boxShadow: '0 0 5px rgba(168, 85, 247, 0.2)'
                  }}
                  onMouseEnter={(e) => {
                    if (gender !== 'other') {
                      e.currentTarget.style.boxShadow = '0 0 10px rgba(168, 85, 247, 0.3)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (gender !== 'other') {
                      e.currentTarget.style.boxShadow = '0 0 5px rgba(168, 85, 247, 0.2)';
                    }
                  }}>
                  <input
                    type="radio"
                    name="gender"
                    value="other"
                    checked={gender === 'other'}
                    onChange={(e) => setGender(e.target.value as 'male' | 'female' | 'other')}
                    className="sr-only"
                  />
                  <span className={`text-sm font-semibold ${gender === 'other' ? 'text-purple-300' : 'text-purple-400/70'}`}
                    style={gender === 'other' ? {
                      textShadow: '0 0 10px rgba(168, 85, 247, 0.8)'
                    } : {}}>
                    無回答
                  </span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-cyan-300 mb-2" style={{
                textShadow: '0 0 5px rgba(0, 255, 255, 0.5)'
              }}>
                プロフィール画像（任意）
              </label>

              {!previewUrl ? (
                <label className="flex flex-col items-center justify-center w-full h-48 border-2 border-dashed rounded-xl cursor-pointer transition-all relative overflow-hidden group" 
                  style={{
                    borderColor: 'rgba(0, 255, 255, 0.3)',
                    background: 'rgba(15, 23, 42, 0.3)',
                    boxShadow: '0 0 10px rgba(0, 255, 255, 0.1)'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 255, 0.6)';
                    e.currentTarget.style.boxShadow = '0 0 20px rgba(0, 255, 255, 0.3)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 255, 0.3)';
                    e.currentTarget.style.boxShadow = '0 0 10px rgba(0, 255, 255, 0.1)';
                  }}>
                  <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/0 via-cyan-500/20 to-cyan-500/0 transform -skew-x-12 -translate-x-full group-hover:translate-x-full transition-transform duration-1000"></div>
                  <Upload className="w-12 h-12 text-cyan-400 mb-2 relative z-10" style={{ filter: 'drop-shadow(0 0 5px rgba(0, 255, 255, 0.5))' }} />
                  <span className="text-sm text-cyan-300 relative z-10" style={{ textShadow: '0 0 5px rgba(0, 255, 255, 0.3)' }}>画像をアップロード</span>
                  <span className="text-xs text-cyan-400/70 mt-1 relative z-10">最大5MB</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageSelect}
                    className="hidden"
                  />
                </label>
              ) : isEditingImage ? (
                <div className="space-y-4">
                  <div className="rounded-xl p-4 relative overflow-hidden" style={{
                    background: 'rgba(15, 23, 42, 0.5)',
                    border: '1px solid rgba(0, 255, 255, 0.2)',
                    boxShadow: '0 0 20px rgba(0, 255, 255, 0.1), inset 0 0 20px rgba(0, 255, 255, 0.05)'
                  }}>
                    <p className="text-sm text-cyan-200 text-center mb-4" style={{
                      textShadow: '0 0 5px rgba(0, 255, 255, 0.3)'
                    }}>
                      ズームと位置を調整して画像の表示範囲を決めてください
                      <br />
                      <span className="text-xs text-cyan-400/70">
                        💡 1本指でドラッグ、2本指でピンチズーム
                      </span>
                    </p>
                    <div 
                      ref={containerRef}
                      className="relative mx-auto rounded-full shadow-2xl cursor-move touch-none" 
                      style={{ 
                        width: 'min(300px, 80vw)', 
                        height: 'min(300px, 80vw)',
                        background: 'rgba(0, 0, 0, 0.3)',
                        boxShadow: '0 0 30px rgba(0, 255, 255, 0.3), inset 0 0 20px rgba(0, 255, 255, 0.1)'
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
                        className="w-full h-full rounded-full"
                        style={{ display: 'block' }}
                      />
                      <div className="absolute inset-0 pointer-events-none rounded-full border-4 shadow-inner" style={{
                        borderColor: 'rgba(0, 255, 255, 0.6)',
                        boxShadow: 'inset 0 0 20px rgba(0, 255, 255, 0.3)'
                      }} />
                    </div>
                    <div className="mt-6 px-4">
                      <label className="block text-sm font-semibold text-cyan-300 mb-3 text-center" style={{
                        textShadow: '0 0 5px rgba(0, 255, 255, 0.5)'
                      }}>
                        ズーム: {Math.round(imageZoom * 100)}%
                      </label>
                      <input
                        type="range"
                        min="0.5"
                        max="3.0"
                        step="0.05"
                        value={imageZoom}
                        onChange={(e) => setImageZoom(Number(e.target.value))}
                        className="w-full h-3 rounded-lg appearance-none cursor-pointer touch-pan-y"
                        style={{
                          background: `linear-gradient(to right, rgba(0, 255, 255, 0.8) 0%, rgba(0, 255, 255, 0.8) ${((imageZoom - 0.5) / 2.5) * 100}%, rgba(0, 255, 255, 0.2) ${((imageZoom - 0.5) / 2.5) * 100}%, rgba(0, 255, 255, 0.2) 100%)`,
                          boxShadow: '0 0 10px rgba(0, 255, 255, 0.3)'
                        }}
                      />
                      <div className="flex justify-between text-xs text-cyan-400/70 mt-2">
                        <span>50%</span>
                        <span>100%</span>
                        <span>200%</span>
                        <span>300%</span>
                      </div>
                      <p className="text-xs text-cyan-400/60 text-center mt-2">
                        💡 スライダーを動かすか、画像を2本指でピンチしてズームできます
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3 justify-center">
                    <button
                      type="button"
                      onClick={handleConfirmImage}
                      className="px-6 py-3 text-white rounded-xl font-semibold transition-all relative overflow-hidden group"
                      style={{
                        background: 'linear-gradient(135deg, rgba(0, 255, 255, 0.2), rgba(255, 0, 255, 0.2))',
                        border: '2px solid rgba(0, 255, 255, 0.5)',
                        boxShadow: '0 0 15px rgba(0, 255, 255, 0.3), inset 0 0 15px rgba(0, 255, 255, 0.1)'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.boxShadow = '0 0 25px rgba(0, 255, 255, 0.5), 0 0 40px rgba(255, 0, 255, 0.3), inset 0 0 15px rgba(0, 255, 255, 0.2)';
                        e.currentTarget.style.transform = 'scale(1.05)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.boxShadow = '0 0 15px rgba(0, 255, 255, 0.3), inset 0 0 15px rgba(0, 255, 255, 0.1)';
                        e.currentTarget.style.transform = 'scale(1)';
                      }}
                    >
                      <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/0 via-cyan-500/50 to-cyan-500/0 transform -skew-x-12 -translate-x-full group-hover:translate-x-full transition-transform duration-1000"></div>
                      <span className="relative z-10" style={{ textShadow: '0 0 10px rgba(0, 255, 255, 0.5)' }}>
                        この画像で決定
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingImage(false);
                        setImageZoom(1.0);
                        setImageOffset({ x: 0, y: 0 });
                      }}
                      className="px-6 py-3 text-gray-300 rounded-xl font-semibold transition-all relative overflow-hidden"
                      style={{
                        background: 'rgba(100, 116, 139, 0.2)',
                        border: '2px solid rgba(100, 116, 139, 0.4)',
                        boxShadow: '0 0 10px rgba(100, 116, 139, 0.2)'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.boxShadow = '0 0 15px rgba(100, 116, 139, 0.4)';
                        e.currentTarget.style.borderColor = 'rgba(100, 116, 139, 0.6)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.boxShadow = '0 0 10px rgba(100, 116, 139, 0.2)';
                        e.currentTarget.style.borderColor = 'rgba(100, 116, 139, 0.4)';
                      }}
                    >
                      キャンセル
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center space-y-3">
                  <div className="relative w-32 h-32">
                    <div className="absolute inset-0 rounded-full overflow-hidden shadow-lg" style={{
                      border: '4px solid rgba(0, 255, 255, 0.6)',
                      boxShadow: '0 0 20px rgba(0, 255, 255, 0.4), inset 0 0 20px rgba(0, 255, 255, 0.1)'
                    }}>
                  <img
                    src={previewUrl}
                    alt="プロフィール画像"
                    className="w-full h-full object-cover"
                  />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingImage(true)}
                      className="px-4 py-2 text-cyan-300 rounded-xl text-sm font-semibold transition-all relative overflow-hidden"
                      style={{
                        background: 'rgba(0, 255, 255, 0.1)',
                        border: '2px solid rgba(0, 255, 255, 0.4)',
                        boxShadow: '0 0 10px rgba(0, 255, 255, 0.2)'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.boxShadow = '0 0 15px rgba(0, 255, 255, 0.4)';
                        e.currentTarget.style.borderColor = 'rgba(0, 255, 255, 0.6)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.boxShadow = '0 0 10px rgba(0, 255, 255, 0.2)';
                        e.currentTarget.style.borderColor = 'rgba(0, 255, 255, 0.4)';
                      }}
                    >
                      <span style={{ textShadow: '0 0 5px rgba(0, 255, 255, 0.5)' }}>編集</span>
                    </button>
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                      className="px-4 py-2 text-red-300 rounded-xl text-sm font-semibold transition-all relative overflow-hidden"
                      style={{
                        background: 'rgba(239, 68, 68, 0.1)',
                        border: '2px solid rgba(239, 68, 68, 0.4)',
                        boxShadow: '0 0 10px rgba(239, 68, 68, 0.2)'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.boxShadow = '0 0 15px rgba(239, 68, 68, 0.4)';
                        e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.6)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.boxShadow = '0 0 10px rgba(239, 68, 68, 0.2)';
                        e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.4)';
                      }}
                  >
                      <span style={{ textShadow: '0 0 5px rgba(239, 68, 68, 0.5)' }}>削除</span>
                  </button>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div className="px-4 py-3 rounded-xl text-sm relative overflow-hidden" style={{
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                boxShadow: '0 0 15px rgba(239, 68, 68, 0.2), inset 0 0 10px rgba(239, 68, 68, 0.1)'
              }}>
                <span className="text-red-300 relative z-10" style={{ textShadow: '0 0 5px rgba(239, 68, 68, 0.5)' }}>
                {error}
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full text-white font-bold py-4 px-6 rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 relative overflow-hidden group"
              style={{
                background: 'linear-gradient(135deg, rgba(0, 255, 255, 0.2), rgba(255, 0, 255, 0.2))',
                border: '2px solid rgba(0, 255, 255, 0.5)',
                boxShadow: '0 0 20px rgba(0, 255, 255, 0.3), inset 0 0 20px rgba(0, 255, 255, 0.1)'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.boxShadow = '0 0 30px rgba(0, 255, 255, 0.6), 0 0 50px rgba(255, 0, 255, 0.3), inset 0 0 20px rgba(0, 255, 255, 0.2)';
                e.currentTarget.style.transform = 'scale(1.02)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.boxShadow = '0 0 20px rgba(0, 255, 255, 0.3), inset 0 0 20px rgba(0, 255, 255, 0.1)';
                e.currentTarget.style.transform = 'scale(1)';
              }}
            >
              <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/0 via-cyan-500/50 to-cyan-500/0 transform -skew-x-12 -translate-x-full group-hover:translate-x-full transition-transform duration-1000"></div>
              <Users className="w-5 h-5 relative z-10" style={{ filter: 'drop-shadow(0 0 5px rgba(0, 255, 255, 0.8))' }} />
              <span className="relative z-10" style={{ textShadow: '0 0 10px rgba(0, 255, 255, 0.5)' }}>
              {isLoading ? '参加中...' : 'イベントに参加'}
              </span>
            </button>
          </form>

          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => setShowAdminModal(true)}
              className="text-sm font-semibold transition-all relative"
              style={{
                color: 'rgba(0, 255, 255, 0.8)',
                textShadow: '0 0 5px rgba(0, 255, 255, 0.5)'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = 'rgba(0, 255, 255, 1)';
                e.currentTarget.style.textShadow = '0 0 10px rgba(0, 255, 255, 0.8)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = 'rgba(0, 255, 255, 0.8)';
                e.currentTarget.style.textShadow = '0 0 5px rgba(0, 255, 255, 0.5)';
              }}
            >
              管理者の方はこちら
            </button>
          </div>
        </div>
      </div>

      {/* 管理者コード入力モーダル */}
      {showAdminModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50" style={{
          background: 'rgba(0, 0, 0, 0.8)'
        }}>
          <div className="rounded-3xl p-6 sm:p-8 max-w-md w-full relative overflow-hidden" style={{
            background: 'rgba(15, 23, 42, 0.9)',
            backdropFilter: 'blur(20px)',
            border: '2px solid rgba(0, 255, 255, 0.3)',
            boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.7), inset 0 0 30px rgba(0, 255, 255, 0.1)'
          }}>
            <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/10 via-fuchsia-500/10 to-purple-500/10 opacity-50"></div>
            <div className="relative z-10">
              <h2 className="text-xl sm:text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-white to-fuchsia-300 mb-4" style={{
                textShadow: '0 0 20px rgba(0, 255, 255, 0.3)',
                letterSpacing: '0.05em'
              }}>
                管理者コードを入力
              </h2>
              <p className="text-sm text-cyan-200 mb-6" style={{
                textShadow: '0 0 5px rgba(0, 255, 255, 0.3)'
              }}>
                管理者ページにアクセスするには、管理者コードが必要です。
              </p>
              <div className="space-y-4">
                <div>
                  <label htmlFor="adminCode" className="block text-sm font-semibold text-cyan-300 mb-2" style={{
                    textShadow: '0 0 5px rgba(0, 255, 255, 0.5)'
                  }}>
                    管理者コード
                  </label>
                  <input
                    type="text"
                    id="adminCode"
                    value={adminCodeInput}
                    onChange={(e) => {
                      setAdminCodeInput(e.target.value);
                      setAdminError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleAdminCodeSubmit();
                      }
                    }}
                    className="w-full px-4 py-3 border-2 rounded-xl font-mono transition-all bg-slate-800/50 backdrop-blur-sm text-cyan-100 placeholder-cyan-500/50 focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400"
                    style={{
                      borderColor: 'rgba(0, 255, 255, 0.3)',
                      boxShadow: '0 0 10px rgba(0, 255, 255, 0.1), inset 0 0 10px rgba(0, 255, 255, 0.05)'
                    }}
                    placeholder="管理者コードを入力"
                    autoFocus
                  />
                </div>
                {adminError && (
                  <p className="text-sm text-red-300 px-3 py-2 rounded-lg" style={{
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    textShadow: '0 0 5px rgba(239, 68, 68, 0.5)'
                  }}>{adminError}</p>
                )}
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAdminModal(false);
                      setAdminCodeInput('');
                      setAdminError('');
                    }}
                    className="flex-1 px-4 py-3 text-gray-300 rounded-xl font-semibold transition-all relative overflow-hidden"
                    style={{
                      background: 'rgba(100, 116, 139, 0.2)',
                      border: '2px solid rgba(100, 116, 139, 0.4)',
                      boxShadow: '0 0 10px rgba(100, 116, 139, 0.2)'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.boxShadow = '0 0 15px rgba(100, 116, 139, 0.4)';
                      e.currentTarget.style.borderColor = 'rgba(100, 116, 139, 0.6)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.boxShadow = '0 0 10px rgba(100, 116, 139, 0.2)';
                      e.currentTarget.style.borderColor = 'rgba(100, 116, 139, 0.4)';
                    }}
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    onClick={handleAdminCodeSubmit}
                    disabled={isCheckingAdminCode || !adminCodeInput.trim()}
                    className="flex-1 px-4 py-3 text-white rounded-xl font-semibold transition-all disabled:opacity-60 disabled:cursor-not-allowed relative overflow-hidden group"
                    style={{
                      background: 'linear-gradient(135deg, rgba(0, 255, 255, 0.2), rgba(255, 0, 255, 0.2))',
                      border: '2px solid rgba(0, 255, 255, 0.5)',
                      boxShadow: '0 0 15px rgba(0, 255, 255, 0.3), inset 0 0 15px rgba(0, 255, 255, 0.1)'
                    }}
                    onMouseEnter={(e) => {
                      if (!isCheckingAdminCode && adminCodeInput.trim()) {
                        e.currentTarget.style.boxShadow = '0 0 25px rgba(0, 255, 255, 0.5), 0 0 40px rgba(255, 0, 255, 0.3), inset 0 0 15px rgba(0, 255, 255, 0.2)';
                        e.currentTarget.style.transform = 'scale(1.05)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.boxShadow = '0 0 15px rgba(0, 255, 255, 0.3), inset 0 0 15px rgba(0, 255, 255, 0.1)';
                      e.currentTarget.style.transform = 'scale(1)';
                    }}
                  >
                    <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/0 via-cyan-500/50 to-cyan-500/0 transform -skew-x-12 -translate-x-full group-hover:translate-x-full transition-transform duration-1000"></div>
                    <span className="relative z-10" style={{ textShadow: '0 0 10px rgba(0, 255, 255, 0.5)' }}>
                      {isCheckingAdminCode ? '確認中...' : '送信'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
