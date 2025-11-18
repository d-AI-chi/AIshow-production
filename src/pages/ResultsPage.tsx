import { useEffect, useState } from 'react';
import { Heart, Sparkles, Trophy, Loader2, CheckCircle2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Match {
  id: string;
  name: string;
  compatibility_score: number;
  profile_image_url: string | null;
  participantId: string;
  participantName: string;
  participantImage: string | null;
  matchedParticipantId: string;
  matchedParticipantName: string;
  matchedParticipantImage: string | null;
  isMyMatch: boolean; // 自分が含まれるペアかどうか
  isTopScore?: boolean; // 最高スコアのペアかどうか
}

interface ResultsPageProps {
  participantId: string;
}

interface ParticipantSlide {
  id: string;
  name: string;
  profileImage: string | null;
}

export function ResultsPage({ participantId }: ResultsPageProps) {
  const [matches, setMatches] = useState<Match[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [participantName, setParticipantName] = useState('');
  const [participantImage, setParticipantImage] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [resultsVisible, setResultsVisible] = useState(false); // results_visibleの状態を管理
  const [participants, setParticipants] = useState<ParticipantSlide[]>([]); // スライドショー用の参加者リスト
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0); // 現在のスライドインデックス
  const [prevSlideIndex, setPrevSlideIndex] = useState<number | null>(null); // 前のスライドインデックス

  useEffect(() => {
    let eventId: string | null = null;
    let subscription: any = null;
    let pollingInterval: NodeJS.Timeout | null = null;
    let lastResultsVisible: boolean | null = null;
    let isProcessing = false;
    
    const checkResultsVisibility = async () => {
      if (isProcessing || !eventId) return;
      
      try {
        isProcessing = true;
        const { data: event, error } = await supabase
          .from('events')
          .select('results_visible')
          .eq('id', eventId)
          .single();

        if (error) {
          console.warn('Error checking results visibility:', error);
          return;
        }

        if (event) {
          const currentResultsVisible = event.results_visible === true;
          
          // 前回の値と比較して変更があった場合のみ更新
          if (lastResultsVisible !== currentResultsVisible) {
            console.log('Results visibility changed (polling):', currentResultsVisible);
            lastResultsVisible = currentResultsVisible;
            setResultsVisible(currentResultsVisible);
            await loadResults(false);
          }
        }
      } catch (err) {
        console.error('Error checking results visibility:', err);
        // エラー時は次回のポーリングまで待機（リトライはしない）
      } finally {
        isProcessing = false;
      }
    };
    
    const setupAndLoad = async () => {
      // 初回読み込み
      await loadResults();
      
      // 参加者のevent_idを取得
      const { data: participant } = await supabase
        .from('participants')
        .select('event_id')
        .eq('id', participantId)
        .single();

      if (!participant?.event_id) return;
      eventId = participant.event_id;

      // 初期値を取得
      const { data: event } = await supabase
        .from('events')
        .select('results_visible')
        .eq('id', eventId)
        .single();
      
      if (event) {
        lastResultsVisible = event.results_visible === true;
      }

      // Realtimeでeventsテーブルの更新を監視
      // チャンネル名を一意にする（タイムスタンプを含める）
      const channelName = `results-${eventId}-${Date.now()}-${Math.random().toString(36).substring(7)}`;
      
      subscription = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'events',
            filter: `id=eq.${eventId}`,
          },
          async (payload) => {
            console.log('Event updated (Realtime):', payload);
            const newResultsVisible = (payload.new as any).results_visible;
            
            // 前回の値と比較して変更があった場合のみ更新
            if (lastResultsVisible !== newResultsVisible) {
              console.log('Results visibility changed (Realtime):', newResultsVisible);
              lastResultsVisible = newResultsVisible;
              setResultsVisible(newResultsVisible === true);
              await loadResults(false);
            }
          }
        )
        .subscribe((status) => {
          console.log('Subscription status (ResultsPage):', status);
          if (status === 'SUBSCRIBED') {
            console.log('Successfully subscribed to events table updates');
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            console.warn('Channel subscription issue, will rely on polling:', status);
          }
        });

      // ポーリングをフォールバックとして追加（5秒ごと）- 500人同時接続対応
      pollingInterval = setInterval(checkResultsVisibility, 5000);
    };

    setupAndLoad();

    return () => {
      if (subscription) {
        console.log('Unsubscribing from events table updates');
        subscription.unsubscribe();
      }
      if (pollingInterval) {
        clearInterval(pollingInterval);
      }
    };
  }, [participantId]);

  // スライドショーの自動切り替え
  useEffect(() => {
    if (participants.length === 0) return;

    const interval = setInterval(() => {
      setCurrentSlideIndex((prev) => {
        setPrevSlideIndex(prev); // 前のスライドインデックスを保存
        return (prev + 1) % participants.length;
      });
    }, 3000); // 3秒ごとに切り替え

    return () => clearInterval(interval);
  }, [participants]);

  const loadResults = async (showLoading = true) => {
    try {
      setError('');
      
      if (showLoading) {
        setIsLoading(true);
      }
      
      const { data: participant, error: participantError } = await supabase
        .from('participants')
        .select('name, profile_image_url, event_id')
        .eq('id', participantId)
        .single();

      if (participantError) {
        console.error('Participant error:', participantError);
        setError('参加者情報の取得に失敗しました。');
        setMatches([]);
        setResultsVisible(false);
        if (showLoading) {
          setIsLoading(false);
        }
        return;
      }

      if (!participant) {
        setError('参加者情報が見つかりませんでした。');
        setMatches([]);
        setResultsVisible(false);
        if (showLoading) {
          setIsLoading(false);
        }
        return;
      }

        setParticipantName(participant.name);
      setParticipantImage(participant.profile_image_url);

      // イベント情報を取得（閾値と公開状態を確認）
      let matchThreshold = 85; // デフォルト値
      let currentResultsVisible = false;
      if (participant.event_id) {
        const { data: event, error: eventError } = await supabase
          .from('events')
          .select('match_threshold, results_visible')
          .eq('id', participant.event_id)
          .maybeSingle();
        
        if (!eventError && event) {
          if (event.match_threshold !== null && event.match_threshold !== undefined) {
            matchThreshold = Number(event.match_threshold);
          }
          currentResultsVisible = event.results_visible === true;
        }
      }

      // results_visibleの状態を更新
      setResultsVisible(currentResultsVisible);

      // 参加者一覧を取得してスライドショー用に設定
      if (participant.event_id) {
        const { data: allParticipants, error: participantsError } = await supabase
          .from('participants')
          .select('id, name, profile_image_url')
          .eq('event_id', participant.event_id)
          .order('created_at', { ascending: true });

        if (!participantsError && allParticipants) {
          const slides: ParticipantSlide[] = allParticipants.map(p => ({
            id: p.id,
            name: p.name,
            profileImage: p.profile_image_url,
          }));
          setParticipants(slides);
        }
      }

      // 非公開中の場合は、スライドショーのみを表示（マッチ結果は取得しない）
      if (!currentResultsVisible) {
        setMatches([]);
        setError('');
        setIsLoading(false);
        return;
      }

      // イベント全体のマッチング結果を取得（自分以外同士のペアも含む）
      const { data: matchResults, error: matchError } = await supabase
        .from('match_results')
        .select(`
          id,
          participant_id,
          matched_participant_id,
          compatibility_score,
          is_hidden,
          participant:participant_id (
            id,
            name,
            profile_image_url
          ),
          matched_participant:matched_participant_id (
            id,
            name,
            profile_image_url
          )
        `)
        .eq('event_id', participant.event_id)
        .order('compatibility_score', { ascending: false });

      if (matchError) {
        console.error('Match results error:', matchError);
        if (matchError.code === 'PGRST116' || matchError.message.includes('permission') || matchError.message.includes('row-level')) {
          setError('結果はまだ公開されていません。しばらくお待ちください。');
        } else {
          setError(`結果の取得に失敗しました: ${matchError.message}`);
        }
        if (showLoading) {
          setIsLoading(false);
        }
        return;
      }

      if (!matchResults || matchResults.length === 0) {
        setError('まだ結果が計算されていません。しばらくお待ちください。');
        if (showLoading) {
          setIsLoading(false);
        }
        return;
      }

      // フィルタリングとフォーマット（重複を防ぐ）
      const formattedMatches: Match[] = [];
      const processedPairs = new Set<string>();

      for (const result of matchResults) {
        const participantData = (result as any).participant;
        const matchedParticipantData = (result as any).matched_participant;

        // 必須チェック
        if (!participantData || !matchedParticipantData) continue;
        
        // 同じ人同士のペアを除外
        if (participantData.id === matchedParticipantData.id) continue;
        
        // 非表示ペアを除外
        if ((result as any).is_hidden === true) continue;
        
        // 閾値未満のペアを除外
        const score = Number((result as any).compatibility_score);
        if (isNaN(score) || score < matchThreshold) continue;

        // 重複を防ぐ（p1-p2とp2-p1は同じペア）
        // IDをソートして一意のキーを生成
        const pairKey = [participantData.id, matchedParticipantData.id]
          .sort()
          .join('-');
        if (processedPairs.has(pairKey)) continue;
        processedPairs.add(pairKey);

        // 自分が含まれるペアかどうかを判定
        const isMyMatch = participantData.id === participantId || matchedParticipantData.id === participantId;

        formattedMatches.push({
          id: pairKey, // 重複防止のためのID
          name: isMyMatch 
            ? (participantData.id === participantId ? matchedParticipantData.name : participantData.name)
            : `${participantData.name} & ${matchedParticipantData.name}`,
          compatibility_score: score, // 数値変換済みのスコアを使用
          profile_image_url: isMyMatch
            ? (participantData.id === participantId ? matchedParticipantData.profile_image_url : participantData.profile_image_url)
            : null, // 自分が含まれない場合は個別の画像は使わない
          participantId: participantData.id,
          participantName: participantData.name,
          participantImage: participantData.profile_image_url,
          matchedParticipantId: matchedParticipantData.id,
          matchedParticipantName: matchedParticipantData.name,
          matchedParticipantImage: matchedParticipantData.profile_image_url,
          isMyMatch: isMyMatch,
        });
      }

      // 最高スコアを計算（ソート前に計算して、isMyMatchの影響を受けないようにする）
      const maxScore = formattedMatches.length > 0 
        ? Math.max(...formattedMatches.map(m => m.compatibility_score))
        : 0;

      // 表示順序を設定：
      // ①自分が含まれるペア（複数ある場合はマッチング率高い順）
      // ②その他ペア（複数ある場合はマッチング率高い順）
      formattedMatches.sort((a, b) => {
        // まず、自分が含まれるペアを優先
        if (a.isMyMatch && !b.isMyMatch) return -1; // aが自分のペア、bがその他 → aを先に
        if (!a.isMyMatch && b.isMyMatch) return 1;   // aがその他、bが自分のペア → bを先に
        
        // 同じカテゴリ（自分のペア同士、またはその他同士）の場合は、スコアの高い順
        return b.compatibility_score - a.compatibility_score;
      });

      // 最高スコアのフラグを設定（同率1位も含む）
      setMatches(formattedMatches.map(match => ({
        ...match,
        isTopScore: match.compatibility_score === maxScore, // 最高スコアかどうかのフラグ
      })));
      setError(''); // 成功時はエラーをクリア
    } catch (err: any) {
      console.error('Error loading results:', err);
      setError(`結果の読み込みに失敗しました: ${err?.message || '不明なエラー'}`);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center relative overflow-hidden cyber-grid">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute inset-0 opacity-20" style={{
            backgroundImage: `
              linear-gradient(rgba(0, 255, 255, 0.1) 1px, transparent 1px),
              linear-gradient(90deg, rgba(0, 255, 255, 0.1) 1px, transparent 1px)
            `,
            backgroundSize: '50px 50px'
          }}></div>
        </div>
        <Loader2 className="w-8 h-8 text-cyan-400 animate-spin relative z-10" style={{
          filter: 'drop-shadow(0 0 10px rgba(0, 255, 255, 0.8))'
        }} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 py-8 px-4 relative overflow-hidden cyber-grid">
      {/* 近未来的な背景要素 */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 opacity-20" style={{
          backgroundImage: `
            linear-gradient(rgba(0, 255, 255, 0.1) 1px, transparent 1px),
            linear-gradient(90deg, rgba(0, 255, 255, 0.1) 1px, transparent 1px)
          `,
          backgroundSize: '50px 50px'
        }}></div>
        <div className="absolute top-20 left-10 w-96 h-96 bg-cyan-500 rounded-full mix-blend-screen filter blur-3xl opacity-20 animate-blob"></div>
        <div className="absolute top-40 right-10 w-96 h-96 bg-fuchsia-500 rounded-full mix-blend-screen filter blur-3xl opacity-20 animate-blob animation-delay-2000"></div>
        <div className="absolute -bottom-20 left-1/2 w-96 h-96 bg-purple-500 rounded-full mix-blend-screen filter blur-3xl opacity-20 animate-blob animation-delay-4000"></div>
        <div className="absolute inset-0 pointer-events-none" style={{
          background: 'linear-gradient(transparent 50%, rgba(0, 255, 255, 0.03) 50%)',
          backgroundSize: '100% 4px',
          animation: 'scanline 8s linear infinite'
        }}></div>
      </div>
      
      <div className="max-w-4xl mx-auto relative z-10">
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
            
            {/* トロフィーアイコン（小さく） */}
            <div className="inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 bg-gradient-to-br from-cyan-400 via-fuchsia-500 to-purple-500 rounded-full shadow-2xl transform hover:scale-110 transition-transform duration-300 relative" style={{
              boxShadow: '0 0 20px rgba(0, 255, 255, 0.5), 0 0 40px rgba(255, 0, 255, 0.3), inset 0 0 15px rgba(0, 255, 255, 0.2)'
            }}>
              <Trophy className="w-7 h-7 sm:w-8 sm:h-8 text-white fill-current drop-shadow-lg" />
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
          <div className="mb-2">
            <p className="text-xs sm:text-sm font-bold mb-2 tracking-widest uppercase flex items-center justify-center gap-1" style={{
              textShadow: '0 0 12px rgba(127, 249, 255, 0.7), 0 0 25px rgba(255, 125, 233, 0.5)',
            }}>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-sky-200" style={{
                textShadow: '0 0 12px rgba(103, 232, 249, 0.6), 0 0 25px rgba(103, 232, 249, 0.4)'
              }}>あいしょう</span>
              <span style={{ color: '#BF0D6E' }}>しんだん</span>
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-black mb-2" style={{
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
            <p className="text-sm sm:text-base px-2 font-medium" style={{
              color: '#F472B6',
              textShadow: '0 0 8px rgba(0, 0, 0, 0.8), 0 0 18px rgba(244, 114, 182, 0.6)'
            }}>
              {resultsVisible ? 'マッチング結果が公開されました！' : '結果は大画面モニターでご確認ください'}
            </p>
          </div>
        </div>

        {/* 非公開中はスライドショー、公開中はマッチ結果を表示 */}
        {!resultsVisible && participants.length > 0 ? (
          /* 非公開中：参加者のプロフィール画像をスライドショー形式で表示 */
          <div className="rounded-3xl p-6 sm:p-8 md:p-10 relative overflow-hidden" style={{
            background: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(20px)',
            border: '2px solid rgba(0, 255, 255, 0.2)',
            boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.5), inset 0 0 30px rgba(0, 255, 255, 0.1)'
          }}>
            <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/10 via-fuchsia-500/10 to-purple-500/10 opacity-50"></div>
            <div className="relative z-10">
              <div className="text-center mb-6">
                <p className="text-base sm:text-lg md:text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-white to-fuchsia-300 mb-2" style={{
                  textShadow: '0 0 10px rgba(0, 255, 255, 0.3)'
                }}>
                  参加者のみなさん
                </p>
              </div>
            <div className="relative w-full max-w-2xl mx-auto overflow-hidden" style={{ height: 'min(400px, 90vw)' }}>
              {/* 右から左へ流れるスライドショー */}
              <div className="relative w-full h-full">
                {participants.map((participant, index) => {
                  const isActive = index === currentSlideIndex;
                  const isPrev = index === prevSlideIndex;
                  
                  // アクティブなスライドと前のスライドのみ表示
                  if (!isActive && !isPrev) {
                    return null;
                  }
                  
                  // 前のスライドは左に流れていくアニメーション
                  if (isPrev && !isActive) {
                    return (
                      <div
                        key={`${participant.id}-prev-${prevSlideIndex}`}
                        className="absolute inset-0 flex flex-col items-center justify-center z-0"
                        style={{
                          animation: 'slideOutToLeft 1s ease-in forwards',
                        }}
                        onAnimationEnd={() => {
                          // アニメーション終了後に前のスライドをクリア
                          if (prevSlideIndex !== null && prevSlideIndex === index) {
                            setPrevSlideIndex(null);
                          }
                        }}
                      >
                        <div className="aspect-square rounded-full overflow-hidden border-4 border-rose-500 shadow-2xl mb-3 sm:mb-4" style={{ width: 'min(300px, 80vw)' }}>
                          {participant.profileImage ? (
                            <img
                              src={participant.profileImage}
                              alt={participant.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-rose-400 to-pink-500 flex items-center justify-center">
                              <span className="text-6xl sm:text-7xl md:text-8xl font-bold text-white">
                                {participant.name.charAt(0)}
                              </span>
                            </div>
                          )}
                        </div>
                        <p className="text-lg sm:text-xl md:text-2xl font-bold text-gray-800 text-center px-2">
                          {participant.name}
                        </p>
                      </div>
                    );
                  }
                  
                  // アクティブなスライドは右から入ってくるアニメーション
                  return (
                    <div
                      key={`${participant.id}-${currentSlideIndex}`}
                      className="absolute inset-0 flex flex-col items-center justify-center z-10"
                      style={{
                        animation: 'slideInFromRight 1s ease-out forwards, float 3s ease-in-out 1s infinite',
                      }}
                    >
                      <div className="aspect-square rounded-full overflow-hidden shadow-2xl mb-3 sm:mb-4 relative" style={{ 
                        width: 'min(300px, 80vw)',
                        border: '4px solid rgba(0, 255, 255, 0.6)',
                        boxShadow: '0 0 30px rgba(0, 255, 255, 0.4), inset 0 0 20px rgba(0, 255, 255, 0.1)'
                      }}>
                        {participant.profileImage ? (
                          <img
                            src={participant.profileImage}
                            alt={participant.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-cyan-500 via-fuchsia-500 to-purple-500 flex items-center justify-center">
                            <span className="text-6xl sm:text-7xl md:text-8xl font-bold text-white" style={{
                              textShadow: '0 0 20px rgba(0, 255, 255, 0.5)'
                            }}>
                              {participant.name.charAt(0)}
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-0 rounded-full animate-pulse opacity-20" style={{
                          background: 'radial-gradient(circle, rgba(0, 255, 255, 0.5) 0%, transparent 70%)'
                        }}></div>
                      </div>
                      <p className="text-lg sm:text-xl md:text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-white to-fuchsia-300 text-center px-2" style={{
                        textShadow: '0 0 10px rgba(0, 255, 255, 0.3)'
                      }}>
                        {participant.name}
                      </p>
                    </div>
                  );
                })}
              </div>
              {/* インジケーター */}
              <div className="mt-6 text-center relative z-20">
                <div className="mt-3 flex justify-center gap-2">
                  {participants.map((_, index) => (
                    <button
                      key={index}
                      onClick={() => {
                        setPrevSlideIndex(currentSlideIndex);
                        setCurrentSlideIndex(index);
                      }}
                      className={`h-2 rounded-full transition-all ${
                        index === currentSlideIndex
                          ? 'w-8'
                          : 'w-2'
                      }`}
                      style={index === currentSlideIndex ? {
                        background: 'rgba(0, 255, 255, 0.8)',
                        boxShadow: '0 0 10px rgba(0, 255, 255, 0.6)'
                      } : {
                        background: 'rgba(0, 255, 255, 0.3)',
                        boxShadow: '0 0 5px rgba(0, 255, 255, 0.2)'
                      }}
                      onMouseEnter={(e) => {
                        if (index !== currentSlideIndex) {
                          e.currentTarget.style.background = 'rgba(0, 255, 255, 0.5)';
                          e.currentTarget.style.boxShadow = '0 0 8px rgba(0, 255, 255, 0.4)';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (index !== currentSlideIndex) {
                          e.currentTarget.style.background = 'rgba(0, 255, 255, 0.3)';
                          e.currentTarget.style.boxShadow = '0 0 5px rgba(0, 255, 255, 0.2)';
                        }
                      }}
                      aria-label={`スライド ${index + 1}`}
                    />
                  ))}
                </div>
                <p className="mt-2 text-xs sm:text-sm text-cyan-300" style={{
                  textShadow: '0 0 5px rgba(0, 255, 255, 0.5)'
                }}>
                  {currentSlideIndex + 1} / {participants.length}
                </p>
              </div>
            </div>
            </div>
          </div>
        ) : resultsVisible && matches.length > 0 ? (
          /* 公開中：マッチ結果を表示 */
          <div className="flex flex-col items-center gap-6 sm:gap-8 lg:gap-10 max-w-5xl mx-auto px-4">
            {matches.map((match, index) => (
              <div
                key={match.id}
                className="relative w-full group"
                style={{
                  animation: `fadeInUp 0.6s ease-out ${index * 0.1}s both`
                }}
              >
                {/* グラスモーフィズム背景 */}
                <div 
                  className="relative rounded-3xl overflow-hidden backdrop-blur-xl transition-all duration-500"
                  style={{
                    background: match.isTopScore 
                      ? 'linear-gradient(135deg, rgba(255, 215, 0, 0.15) 0%, rgba(255, 140, 0, 0.15) 100%)'
                      : match.isMyMatch
                      ? 'linear-gradient(135deg, rgba(236, 72, 153, 0.15) 0%, rgba(219, 39, 119, 0.15) 100%)'
                      : 'linear-gradient(135deg, rgba(255, 255, 255, 0.1) 0%, rgba(255, 255, 255, 0.05) 100%)',
                    border: match.isTopScore
                      ? '2px solid rgba(255, 215, 0, 0.4)'
                      : match.isMyMatch
                      ? '2px solid rgba(236, 72, 153, 0.4)'
                      : '1px solid rgba(255, 255, 255, 0.2)',
                    boxShadow: match.isTopScore
                      ? '0 20px 60px rgba(255, 215, 0, 0.3), 0 0 40px rgba(255, 140, 0, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.3)'
                      : match.isMyMatch
                      ? '0 20px 60px rgba(236, 72, 153, 0.3), 0 0 40px rgba(219, 39, 119, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.3)'
                      : '0 20px 60px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.2)',
                  }}
                >
                  {/* 光沢効果 */}
                  <div 
                    className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500"
                    style={{
                      background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.1) 0%, transparent 50%)'
                    }}
                  />
                  
                  <div className="relative z-10 p-4 sm:p-6 md:p-8 lg:p-12">
                    {/* バッジ */}
                    <div className="flex justify-center gap-2 sm:gap-3 mb-4 sm:mb-6 flex-wrap">
                      {match.isTopScore && (
                        <div 
                          className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-6 py-2 sm:py-3 rounded-full text-xs sm:text-sm font-semibold tracking-wide"
                          style={{
                            background: 'linear-gradient(135deg, rgba(255, 215, 0, 0.9) 0%, rgba(255, 140, 0, 0.9) 100%)',
                            color: '#1a1a1a',
                            boxShadow: '0 8px 24px rgba(255, 215, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.5)',
                            textShadow: '0 1px 2px rgba(0, 0, 0, 0.1)'
                          }}
                        >
                          <Trophy className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
                          <span>最高のペア</span>
                        </div>
                      )}
                      {match.isMyMatch && (
                        <div 
                          className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-6 py-2 sm:py-3 rounded-full text-xs sm:text-sm font-semibold tracking-wide"
                          style={{
                            background: 'linear-gradient(135deg, rgba(236, 72, 153, 0.9) 0%, rgba(219, 39, 119, 0.9) 100%)',
                            color: '#ffffff',
                            boxShadow: '0 8px 24px rgba(236, 72, 153, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.3)',
                            textShadow: '0 1px 2px rgba(0, 0, 0, 0.2)'
                          }}
                        >
                          <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
                          <span>あなた</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-row items-center justify-center gap-3 sm:gap-4 md:gap-6 lg:gap-12">
                      {/* 参加者1 */}
                      <div className="flex flex-col items-center flex-shrink-0">
                        <div className="relative mb-3 sm:mb-4">
                          <div 
                            className={`rounded-full overflow-hidden transition-transform duration-300 group-hover:scale-105 ${
                              match.isMyMatch && match.participantId === participantId ? 'ring-2 sm:ring-4 ring-rose-400 ring-offset-1 sm:ring-offset-2' : ''
                            }`}
                            style={{
                              width: 'clamp(70px, 15vw, 140px)',
                              height: 'clamp(70px, 15vw, 140px)',
                              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25), inset 0 0 0 2px rgba(255, 255, 255, 0.3)',
                            }}
                          >
                            {match.participantImage ? (
                              <img
                                src={match.participantImage}
                                alt={match.participantName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div 
                                className="w-full h-full flex items-center justify-center"
                                style={{
                                  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
                                }}
                              >
                                <span 
                                  className="font-bold text-white"
                                  style={{ fontSize: 'clamp(2rem, 5vw, 4rem)' }}
                                >
                                  {match.participantName.charAt(0)}
                                </span>
                              </div>
                            )}
                          </div>
                          {match.isTopScore && (
                            <div className="absolute -top-1 -right-1 sm:-top-2 sm:-right-2">
                              <Sparkles 
                                className="text-amber-400 fill-current drop-shadow-lg" 
                                style={{ width: 'clamp(20px, 3.5vw, 40px)', height: 'clamp(20px, 3.5vw, 40px)' }}
                              />
                            </div>
                          )}
                        </div>
                        <p 
                          className="font-semibold text-center max-w-[100px] sm:max-w-[120px] truncate px-1"
                          style={{
                            color: '#1e3a8a',
                            fontSize: 'clamp(0.75rem, 2.5vw, 1.125rem)',
                            textShadow: '0 1px 2px rgba(255, 255, 255, 0.3)'
                          }}
                        >
                          {match.participantName}
                        </p>
                      </div>

                      {/* 相性度表示 */}
                      <div className="flex flex-col items-center flex-shrink-0">
                        <div className="relative mb-2 sm:mb-3">
                          <div 
                            className="relative flex items-center justify-center"
                            style={{
                              width: 'clamp(80px, 18vw, 180px)',
                              height: 'clamp(80px, 18vw, 180px)',
                            }}
                          >
                            {/* 背景の円形グラデーション */}
                            <div 
                              className="absolute inset-0 rounded-full"
                              style={{
                                background: `conic-gradient(from 0deg, rgba(255, 107, 107, 0.3) 0%, rgba(255, 159, 64, 0.3) ${match.compatibility_score}%, rgba(255, 255, 255, 0.1) ${match.compatibility_score}%)`,
                                filter: 'blur(15px)',
                              }}
                            />
                            {/* メインのハート */}
                            <Heart 
                              className="relative text-rose-400 fill-current drop-shadow-2xl transition-all duration-300 group-hover:scale-110" 
                              style={{ 
                                width: 'clamp(50px, 12vw, 120px)', 
                                height: 'clamp(50px, 12vw, 120px)',
                                filter: 'drop-shadow(0 6px 20px rgba(255, 107, 107, 0.4))'
                              }} 
                            />
                            {/* パーセンテージ */}
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span 
                                className="font-black text-white drop-shadow-2xl"
                                style={{
                                  fontSize: 'clamp(1.25rem, 4.5vw, 2.5rem)',
                                  textShadow: '0 3px 10px rgba(0, 0, 0, 0.4)'
                                }}
                              >
                                {Math.round(match.compatibility_score)}%
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 参加者2 */}
                      <div className="flex flex-col items-center flex-shrink-0">
                        <div className="relative mb-3 sm:mb-4">
                          <div 
                            className={`rounded-full overflow-hidden transition-transform duration-300 group-hover:scale-105 ${
                              match.isMyMatch && match.matchedParticipantId === participantId ? 'ring-2 sm:ring-4 ring-rose-400 ring-offset-1 sm:ring-offset-2' : ''
                            }`}
                            style={{
                              width: 'clamp(70px, 15vw, 140px)',
                              height: 'clamp(70px, 15vw, 140px)',
                              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25), inset 0 0 0 2px rgba(255, 255, 255, 0.3)',
                            }}
                          >
                            {match.matchedParticipantImage ? (
                              <img
                                src={match.matchedParticipantImage}
                                alt={match.matchedParticipantName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div 
                                className="w-full h-full flex items-center justify-center"
                                style={{
                                  background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)'
                                }}
                              >
                                <span 
                                  className="font-bold text-white"
                                  style={{ fontSize: 'clamp(2rem, 5vw, 4rem)' }}
                                >
                                  {match.matchedParticipantName.charAt(0)}
                                </span>
                              </div>
                            )}
                          </div>
                          {match.isTopScore && (
                            <div className="absolute -top-1 -right-1 sm:-top-2 sm:-right-2">
                              <Sparkles 
                                className="text-amber-400 fill-current drop-shadow-lg" 
                                style={{ width: 'clamp(20px, 3.5vw, 40px)', height: 'clamp(20px, 3.5vw, 40px)' }}
                              />
                            </div>
                          )}
                        </div>
                        <p 
                          className="font-semibold text-center max-w-[100px] sm:max-w-[120px] truncate px-1"
                          style={{
                            color: '#1e3a8a',
                            fontSize: 'clamp(0.75rem, 2.5vw, 1.125rem)',
                            textShadow: '0 1px 2px rgba(255, 255, 255, 0.3)'
                          }}
                        >
                          {match.matchedParticipantName}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : resultsVisible && matches.length === 0 && !isLoading ? (
          <div className="rounded-3xl p-4 sm:p-6 md:p-8 text-center relative overflow-hidden" style={{
            background: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(20px)',
            border: '2px solid rgba(0, 255, 255, 0.2)',
            boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.5), inset 0 0 20px rgba(0, 255, 255, 0.1)'
          }}>
            <p className="text-sm sm:text-base text-cyan-200" style={{
              textShadow: '0 0 5px rgba(0, 255, 255, 0.3)'
            }}>
              まだ結果が計算されていません。しばらくお待ちください。
            </p>
          </div>
        ) : error ? (
          <div className="rounded-3xl p-4 sm:p-6 md:p-8 text-center relative overflow-hidden" style={{
            background: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(20px)',
            border: '2px solid rgba(239, 68, 68, 0.3)',
            boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.5), inset 0 0 20px rgba(239, 68, 68, 0.1)'
          }}>
            <p className="text-sm sm:text-base text-red-300" style={{
              textShadow: '0 0 5px rgba(239, 68, 68, 0.5)'
            }}>{error}</p>
          </div>
        ) : (
          <div className="rounded-3xl p-4 sm:p-6 md:p-8 text-center relative overflow-hidden" style={{
            background: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(20px)',
            border: '2px solid rgba(0, 255, 255, 0.2)',
            boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.5), inset 0 0 20px rgba(0, 255, 255, 0.1)'
          }}>
            <Loader2 className="w-6 h-6 sm:w-8 sm:h-8 text-cyan-400 animate-spin mx-auto mb-4" style={{
              filter: 'drop-shadow(0 0 5px rgba(0, 255, 255, 0.8))'
            }} />
            <p className="text-sm sm:text-base text-cyan-200" style={{
              textShadow: '0 0 5px rgba(0, 255, 255, 0.3)'
            }}>
              読み込み中...
            </p>
          </div>
        )}

        <div className="mt-6 sm:mt-8 rounded-3xl p-4 sm:p-6 relative overflow-hidden" style={{
          background: 'rgba(15, 23, 42, 0.7)',
          backdropFilter: 'blur(20px)',
          border: '2px solid rgba(0, 255, 255, 0.2)',
          boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.5), inset 0 0 20px rgba(0, 255, 255, 0.1)'
        }}>
          <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/10 via-fuchsia-500/10 to-purple-500/10 opacity-50"></div>
          <div className="relative z-10">
            <h2 className="text-lg sm:text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-white to-fuchsia-300 mb-2 sm:mb-3" style={{
              textShadow: '0 0 10px rgba(0, 255, 255, 0.3)'
            }}>
              診断について
            </h2>
            <p className="text-cyan-200 text-xs sm:text-sm leading-relaxed" style={{
              textShadow: '0 0 5px rgba(0, 255, 255, 0.3)'
            }}>
              この診断結果は、アンケートの回答を基に計算されています。
              相性の良い方々と楽しく交流してください。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
