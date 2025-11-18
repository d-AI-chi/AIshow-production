import { useEffect, useState, useRef } from 'react';
import { Heart, Trophy, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface MatchPair {
  participantId: string;
  participantName: string;
  participantImage: string | null;
  matchedParticipantId: string;
  matchedParticipantName: string;
  matchedParticipantImage: string | null;
  score: number;
  isTopScore?: boolean; // 最高スコアのペアかどうか
}

interface DisplayPageProps {
  eventId: string;
}

interface AnswerNotification {
  id: string;
  participantName: string;
  participantImage: string | null;
  timestamp: number;
  fromSide: 'left' | 'right'; // 左からか右からか
  isExiting: boolean; // 消えているかどうか
}

interface ParticipantSlide {
  id: string;
  name: string;
  profileImage: string | null;
}

export function DisplayPage({ eventId }: DisplayPageProps) {
  const [matchPairs, setMatchPairs] = useState<MatchPair[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [eventName, setEventName] = useState('');
  const [matchThreshold, setMatchThreshold] = useState(85);
  const [notifications, setNotifications] = useState<AnswerNotification[]>([]);
  const processedAnswerIdsRef = useRef<Set<string>>(new Set());
  const notifiedParticipantsRef = useRef<Set<string>>(new Set());
  const [participants, setParticipants] = useState<ParticipantSlide[]>([]); // スライドショー用の参加者リスト
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0); // 現在のスライドインデックス
  const [prevSlideIndex, setPrevSlideIndex] = useState<number | null>(null); // 前のスライドインデックス
  const lastResultsVisibleRef = useRef<boolean | null>(null); // 前回のresults_visibleの値
  const lastMatchThresholdRef = useRef<number | null>(null); // 前回のmatch_thresholdの値

  const checkForNewAnswers = async () => {
    try {
      // 質問数を取得（必要なカラムのみ）
      const { data: questions, error: questionsError } = await supabase
        .from('questions')
        .select('id')
        .eq('event_id', eventId);

      if (questionsError) {
        console.warn('Error fetching questions:', questionsError);
        return;
      }

      if (!questions || questions.length === 0) return;

      // 全参加者を取得（必要なカラムのみ）
      const { data: participants, error: participantsError } = await supabase
        .from('participants')
        .select('id, name, profile_image_url')
        .eq('event_id', eventId);

      if (participantsError) {
        console.warn('Error fetching participants:', participantsError);
        return;
      }

      if (!participants) return;

      // 各参加者の回答数を確認（バッチ処理で最適化）
      const checkPromises = participants.map(async (participant) => {
        // 既に通知済みの参加者はスキップ
        if (notifiedParticipantsRef.current.has(participant.id)) return null;

        const { count: answerCount, error: answerError } = await supabase
          .from('answers')
          .select('*', { count: 'exact', head: true })
          .eq('participant_id', participant.id);

        if (answerError) {
          console.warn(`Error checking answers for participant ${participant.id}:`, answerError);
          return null;
        }

        // 全質問に回答した場合、通知を表示
        if (answerCount && answerCount >= questions.length) {
          notifiedParticipantsRef.current.add(participant.id);
          return participant;
        }
        return null;
      });

      const completedParticipants = (await Promise.all(checkPromises)).filter(p => p !== null);

      // 通知を追加
      completedParticipants.forEach((participant) => {
        if (!participant) return;
        
        const notificationId = `notification-${Date.now()}-${Math.random()}`;
        // 左右交互に表示（現在の通知の数で判定）
        setNotifications(prev => {
          const fromSide = prev.length % 2 === 0 ? 'left' : 'right';
          return [...prev, {
            id: notificationId,
            participantName: participant.name,
            participantImage: participant.profile_image_url,
            timestamp: Date.now(),
            fromSide: fromSide,
            isExiting: false,
          }];
        });

        console.log('Notification added via polling for:', participant.name);

        // 4秒後に消えるアニメーションを開始
        setTimeout(() => {
          setNotifications(prev => prev.map(n => 
            n.id === notificationId ? { ...n, isExiting: true } : n
          ));
        }, 4000);

        // 6秒後に通知を削除
        setTimeout(() => {
          setNotifications(prev => prev.filter(n => n.id !== notificationId));
        }, 6000);
      });
    } catch (err) {
      console.error('Error checking for new answers:', err);
    }
  };

  useEffect(() => {
    loadDisplayData();
    loadInitialAnswers();
    checkForNewAnswers();

    let isProcessing = false;

    // イベントの状態をチェックする関数（デバウンス付き）
    const checkEventState = async () => {
      if (isProcessing) return;
      
      try {
        isProcessing = true;
        const { data: event, error } = await supabase
          .from('events')
          .select('results_visible, match_threshold')
          .eq('id', eventId)
          .single();

        if (error) {
          console.warn('Error checking event state:', error);
          return;
        }

        if (event) {
          const currentResultsVisible = event.results_visible === true;
          const currentMatchThreshold = event.match_threshold ? Number(event.match_threshold) : 85;
          if (
            lastResultsVisibleRef.current !== currentResultsVisible ||
            lastMatchThresholdRef.current !== currentMatchThreshold
          ) {
            console.log('Event state changed (polling):', { 
              resultsVisible: currentResultsVisible, 
              matchThreshold: currentMatchThreshold
            });
            lastResultsVisibleRef.current = currentResultsVisible;
            lastMatchThresholdRef.current = currentMatchThreshold;
            await loadDisplayData();
          }
        }
      } catch (err) {
        console.error('Error checking event state:', err);
        // エラー時は次回のポーリングまで待機（リトライはしない）
      } finally {
        isProcessing = false;
      }
    };

    // 初期値を取得（必要なカラムのみ）
    supabase
      .from('events')
      .select('results_visible, match_threshold')
      .eq('id', eventId)
      .single()
      .then(({ data: event, error }) => {
        if (error) {
          console.warn('Error fetching initial event state:', error);
          return;
        }
        if (event) {
          lastResultsVisibleRef.current = event.results_visible === true;
          lastMatchThresholdRef.current = event.match_threshold ? Number(event.match_threshold) : 85;
        }
      })
      .catch((err) => {
        console.error('Error in initial event state fetch:', err);
      });

    // 定期的に更新（5秒ごと）- 500人同時接続対応
    const interval = setInterval(checkEventState, 5000);
    // 回答状況を定期的にチェック（5秒ごと）- 500人同時接続対応
    const answerCheckInterval = setInterval(checkForNewAnswers, 5000);

    // Realtimeで更新を監視
    // チャンネル名を一意にする（タイムスタンプを含める）
    const channelName = `display-${eventId}-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    
    const subscription = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'match_results',
        },
        () => {
          loadDisplayData();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'events',
          filter: `id=eq.${eventId}`,
        },
        (payload) => {
          console.log('Event updated (Realtime):', payload);
          const newResultsVisible = (payload.new as any).results_visible === true;
          const newMatchThreshold = (payload.new as any).match_threshold 
            ? Number((payload.new as any).match_threshold) 
            : 85;
          // 前回の値と比較して変更があった場合のみ更新
          if (
            lastResultsVisibleRef.current !== newResultsVisible ||
            lastMatchThresholdRef.current !== newMatchThreshold
          ) {
            console.log('Event state changed (Realtime):', { 
              resultsVisible: newResultsVisible, 
              matchThreshold: newMatchThreshold
            });
            lastResultsVisibleRef.current = newResultsVisible;
            lastMatchThresholdRef.current = newMatchThreshold;
            loadDisplayData();
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'answers',
        },
        async (payload) => {
          console.log('Answer INSERT detected:', payload);
          // 新しい回答が追加されたとき
          const answer = payload.new as any;
          if (answer.participant_id && !processedAnswerIdsRef.current.has(answer.id)) {
            processedAnswerIdsRef.current.add(answer.id);
            
            // 参加者情報を取得
            const { data: participant } = await supabase
              .from('participants')
              .select('name, profile_image_url, event_id')
              .eq('id', answer.participant_id)
              .single();

            if (participant && participant.event_id === eventId) {
              console.log('Participant found:', participant.name);
              
              // この参加者の回答数を確認
              const { data: questions } = await supabase
                .from('questions')
                .select('id')
                .eq('event_id', eventId);

              const { count: answerCount } = await supabase
                .from('answers')
                .select('*', { count: 'exact', head: true })
                .eq('participant_id', answer.participant_id);

              console.log('Questions:', questions?.length, 'Answers:', answerCount);

              // 全質問に回答した場合のみ通知を表示
              if (questions && answerCount && answerCount >= questions.length) {
                // 既に通知済みの参加者かチェック（同じ参加者の通知は1回のみ）
                if (!notifiedParticipantsRef.current.has(participant.id)) {
                  notifiedParticipantsRef.current.add(participant.id);
                  
                  const notificationId = `notification-${Date.now()}-${Math.random()}`;
                  // 左右交互に表示（現在の通知の数で判定）
                  setNotifications(prev => {
                    const fromSide = prev.length % 2 === 0 ? 'left' : 'right';
                    return [...prev, {
                      id: notificationId,
                      participantName: participant.name,
                      participantImage: participant.profile_image_url,
                      timestamp: Date.now(),
                      fromSide: fromSide,
                      isExiting: false,
                    }];
                  });

                  console.log('Notification added for:', participant.name);

                  // 4秒後に消えるアニメーションを開始
                  setTimeout(() => {
                    setNotifications(prev => prev.map(n => 
                      n.id === notificationId ? { ...n, isExiting: true } : n
                    ));
                  }, 4000);

                  // 6秒後に通知を削除（ただし、notifiedParticipantsRefからは削除しない - 1人1回のみ表示するため）
                  setTimeout(() => {
                    setNotifications(prev => prev.filter(n => n.id !== notificationId));
                  }, 6000);
                }
              }
            }
          }
        }
      )
      .subscribe();

    return () => {
      clearInterval(interval);
      clearInterval(answerCheckInterval);
      subscription.unsubscribe();
    };
  }, [eventId]);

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

  const loadInitialAnswers = async () => {
    // 既存の回答IDを取得して、重複通知を防ぐ
    const { data: answers } = await supabase
      .from('answers')
      .select('id, participant_id')
      .eq('event_id', eventId);

    if (answers) {
      processedAnswerIdsRef.current = new Set(answers.map(a => a.id));
      
      // 既に全質問に回答した参加者を取得
      const { data: questions } = await supabase
        .from('questions')
        .select('id')
        .eq('event_id', eventId);

      if (questions) {
        const participantIds = new Set(answers.map(a => a.participant_id));
        for (const participantId of participantIds) {
          const { count } = await supabase
            .from('answers')
            .select('*', { count: 'exact', head: true })
            .eq('participant_id', participantId);
          
          if (count && count >= questions.length) {
            notifiedParticipantsRef.current.add(participantId);
          }
        }
      }
    }
  };

  const loadDisplayData = async () => {
    try {
      // イベント情報を取得
      const { data: event, error: eventError } = await supabase
        .from('events')
        .select('name, match_threshold, results_visible')
        .eq('id', eventId)
        .single();

      if (eventError) throw eventError;
      if (!event) return;

      setEventName(event.name || '');
      
      // 最新のマッチング閾値を取得（stateではなく、イベントから直接取得）
      const currentThreshold = event.match_threshold ? Number(event.match_threshold) : 85;
      setMatchThreshold(currentThreshold);


      // 参加者一覧を取得してスライドショー用に設定
      const { data: allParticipants, error: participantsError } = await supabase
        .from('participants')
        .select('id, name, profile_image_url')
        .eq('event_id', eventId)
        .order('created_at', { ascending: true });

      if (!participantsError && allParticipants) {
        const slides: ParticipantSlide[] = allParticipants.map(p => ({
          id: p.id,
          name: p.name,
          profileImage: p.profile_image_url,
        }));
        setParticipants(slides);
      }

      // 結果が公開されていない場合はスライドショーのみ表示
      if (!event.results_visible) {
        setMatchPairs([]);
        setIsLoading(false);
        return;
      }

      // マッチング結果を取得
      const { data: matchResults, error: matchError } = await (supabase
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
        .eq('event_id', eventId)
        .order('compatibility_score', { ascending: false }) as any);

      if (matchError) throw matchError;

      // フィルタリングとフォーマット（ResultsPageと同じロジック）
      const formattedPairs: MatchPair[] = [];
      const processedPairs = new Set<string>();

      for (const result of matchResults || []) {
        const participant = (result as any).participant;
        const matchedParticipant = (result as any).matched_participant;

        // 必須チェック
        if (!participant || !matchedParticipant) continue;
        
        // 同じ人同士のペアを除外
        if (participant.id === matchedParticipant.id) continue;
        
        // 非表示ペアを除外
        if ((result as any).is_hidden === true) continue;
        
        // 閾値未満のペアを除外（最新の閾値を使用）
        const score = Number((result as any).compatibility_score);
        if (isNaN(score) || score < currentThreshold) continue;

        // 重複を防ぐ（p1-p2とp2-p1は同じペア）
        // IDをソートして一意のキーを生成
        const pairKey = [participant.id, matchedParticipant.id]
          .sort()
          .join('-');
        if (processedPairs.has(pairKey)) continue;
        processedPairs.add(pairKey);

        formattedPairs.push({
          participantId: participant.id,
          participantName: participant.name,
          participantImage: participant.profile_image_url,
          matchedParticipantId: matchedParticipant.id,
          matchedParticipantName: matchedParticipant.name,
          matchedParticipantImage: matchedParticipant.profile_image_url,
          score: score, // 数値変換済みのスコアを使用
        });
      }

      // スコア順にソート
      formattedPairs.sort((a, b) => b.score - a.score);

      // 最高スコアを計算（同率1位を判定するため）
      const maxScore = formattedPairs.length > 0 ? formattedPairs[0].score : 0;

      // 最高スコアのフラグを追加
      const pairsWithTopScore = formattedPairs.map(pair => ({
        ...pair,
        isTopScore: pair.score === maxScore,
      }));

      setMatchPairs(pairsWithTopScore);
    } catch (err: any) {
      console.error('Error loading display data:', err);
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
        <div className="text-center relative z-10">
          <Trophy className="w-16 h-16 text-cyan-400 animate-pulse mx-auto mb-4" style={{
            filter: 'drop-shadow(0 0 10px rgba(0, 255, 255, 0.8))'
          }} />
          <p className="text-xl text-cyan-200" style={{
            textShadow: '0 0 10px rgba(0, 255, 255, 0.3)'
          }}>読み込み中...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 py-8 px-6 relative overflow-hidden cyber-grid">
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
      {/* 回答通知の吹き出し */}
      {notifications.map((notification, index) => {
        // 上下に分散して配置
        const topPositions = ['10%', '20%', '30%', '40%', '50%', '60%', '70%', '80%'];
        const topPosition = topPositions[index % topPositions.length];
        
        // アニメーションを決定
        const slideInAnimation = notification.fromSide === 'left' 
          ? 'bubbleSlideInFromLeft 0.6s ease-out forwards'
          : 'bubbleSlideInFromRight 0.6s ease-out forwards';
        
        const slideOutAnimation = notification.fromSide === 'left'
          ? 'bubbleSlideOutToRight 0.6s ease-out forwards'
          : 'bubbleSlideOutToLeft 0.6s ease-out forwards';
        
        const animation = notification.isExiting ? slideOutAnimation : slideInAnimation;
        
        // 位置を決定（左からか右からか）
        const positionStyle = notification.fromSide === 'left'
          ? { top: topPosition, left: '2%' }
          : { top: topPosition, right: '2%' };
        
        return (
          <div
            key={notification.id}
            className="fixed z-50"
            style={{
              ...positionStyle,
              animation: animation,
            }}
          >
            {/* 吹き出し本体 */}
            <div className="relative bg-white rounded-2xl shadow-2xl p-4 sm:p-6 flex items-center gap-4 border-4 border-rose-500 max-w-sm" style={{
              boxShadow: '0 10px 40px rgba(236, 72, 153, 0.4)'
            }}>
              {/* 吹き出しのしっぽ（三角形） */}
              <div 
                className="absolute"
                style={{
                  [notification.fromSide === 'left' ? 'left' : 'right']: '-12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: 0,
                  height: 0,
                  borderTop: '12px solid transparent',
                  borderBottom: '12px solid transparent',
                  [notification.fromSide === 'left' ? 'borderRight' : 'borderLeft']: '12px solid white',
                }}
              />
              <div 
                className="absolute"
                style={{
                  [notification.fromSide === 'left' ? 'left' : 'right']: '-16px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: 0,
                  height: 0,
                  borderTop: '14px solid transparent',
                  borderBottom: '14px solid transparent',
                  [notification.fromSide === 'left' ? 'borderRight' : 'borderLeft']: '14px solid rgb(244, 63, 94)',
                  zIndex: -1,
                }}
              />
              
              <div className="flex-shrink-0">
                {notification.participantImage ? (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-rose-500">
                    <img
                      src={notification.participantImage}
                      alt={notification.participantName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 bg-gradient-to-br from-rose-400 to-pink-500 rounded-full flex items-center justify-center border-2 border-rose-500">
                    <span className="text-3xl sm:text-4xl font-bold text-white">
                      {notification.participantName.charAt(0)}
                    </span>
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xl sm:text-2xl font-bold text-gray-800 truncate">
                  {notification.participantName}さん
                </div>
                <div className="text-base sm:text-lg text-rose-600 font-semibold">
                  回答完了しました！✨
                </div>
              </div>
              <div className="text-3xl sm:text-4xl flex-shrink-0">🎉</div>
            </div>
          </div>
        );
      })}

      <div className="max-w-7xl mx-auto relative z-10">
        {/* ヘッダー */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-4 sm:gap-6 mb-6">
            {/* 新郎の写真（デフォルト画像を使用） */}
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden shadow-2xl relative" style={{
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
                    placeholder.innerHTML = '<span class="text-cyan-400/50 text-sm">新郎</span>';
                    parent.appendChild(placeholder);
                  }
                }}
              />
              <div className="absolute inset-0 rounded-full animate-pulse opacity-20" style={{
                background: 'radial-gradient(circle, rgba(0, 255, 255, 0.5) 0%, transparent 70%)'
              }}></div>
            </div>
            
            {/* トロフィーアイコン（小さく） */}
            <div className="inline-flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 bg-gradient-to-br from-cyan-400 via-fuchsia-500 to-purple-500 rounded-full shadow-2xl transform hover:scale-110 transition-transform duration-300 relative" style={{
              boxShadow: '0 0 20px rgba(0, 255, 255, 0.5), 0 0 40px rgba(255, 0, 255, 0.3), inset 0 0 15px rgba(0, 255, 255, 0.2)'
            }}>
              <Trophy className="w-8 h-8 sm:w-10 sm:h-10 text-white fill-current drop-shadow-lg" />
              <div className="absolute inset-0 rounded-full animate-ping opacity-20" style={{
                background: 'radial-gradient(circle, rgba(0, 255, 255, 0.5) 0%, transparent 70%)'
              }}></div>
            </div>
            
            {/* 新婦の写真（デフォルト画像を使用） */}
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden shadow-2xl relative" style={{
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
                    placeholder.innerHTML = '<span class="text-fuchsia-400/50 text-sm">新婦</span>';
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
            <p className="text-lg sm:text-xl font-bold mb-2 tracking-widest uppercase flex items-center justify-center gap-2" style={{
              textShadow: '0 0 12px rgba(127, 249, 255, 0.7), 0 0 25px rgba(255, 125, 233, 0.5)',
            }}>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-sky-200" style={{
                textShadow: '0 0 12px rgba(103, 232, 249, 0.6), 0 0 25px rgba(103, 232, 249, 0.4)'
              }}>あいしょう</span>
              <span style={{ color: '#BF0D6E' }}>しんだん</span>
            </p>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-black mb-2" style={{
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

        {/* マッチング結果 */}
        {matchPairs.length === 0 ? (
          <div className="bg-white rounded-3xl shadow-2xl p-8 lg:p-12">
            <div className="text-center mb-8">
              <p className="text-xl lg:text-2xl font-bold text-gray-800 mb-2">
                参加者のみなさん
              </p>
              <p className="text-base lg:text-lg text-gray-600">
                結果は準備中です
              </p>
            </div>
            {/* 参加者のプロフィール画像をスライドショー形式で表示 */}
            {participants.length > 0 && (
              <div className="relative w-full max-w-3xl mx-auto overflow-hidden" style={{ height: 'min(400px, 90vw, 70vh)' }}>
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
                          <div className="aspect-square rounded-full overflow-hidden border-4 border-rose-500 shadow-2xl mb-4 sm:mb-6" style={{ width: 'min(300px, 80vw)' }}>
                            {participant.profileImage ? (
                              <img
                                src={participant.profileImage}
                                alt={participant.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full bg-gradient-to-br from-rose-400 to-pink-500 flex items-center justify-center">
                                <span className="text-6xl sm:text-7xl lg:text-9xl font-bold text-white">
                                  {participant.name.charAt(0)}
                                </span>
                              </div>
                            )}
                          </div>
                          <p className="text-lg sm:text-xl lg:text-3xl font-bold text-gray-800 text-center px-2">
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
                        <div className="aspect-square rounded-full overflow-hidden border-4 border-rose-500 shadow-2xl mb-4 sm:mb-6" style={{ width: 'min(300px, 80vw)' }}>
                          {participant.profileImage ? (
                            <img
                              src={participant.profileImage}
                              alt={participant.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-rose-400 to-pink-500 flex items-center justify-center">
                              <span className="text-6xl sm:text-7xl lg:text-9xl font-bold text-white">
                                {participant.name.charAt(0)}
                              </span>
                            </div>
                          )}
                        </div>
                        <p className="text-lg sm:text-xl lg:text-3xl font-bold text-gray-800 text-center px-2">
                          {participant.name}
                        </p>
                      </div>
                    );
                  })}
                </div>
                {/* インジケーター */}
                <div className="mt-4 sm:mt-8 text-center relative z-20">
                  <div className="mt-2 sm:mt-4 flex justify-center gap-2">
                    {participants.map((_, index) => (
                      <button
                        key={index}
                        onClick={() => {
                          setPrevSlideIndex(currentSlideIndex);
                          setCurrentSlideIndex(index);
                        }}
                        className={`h-2 rounded-full transition-all ${
                          index === currentSlideIndex
                            ? 'bg-rose-500 w-8'
                            : 'bg-gray-300 hover:bg-gray-400 w-2'
                        }`}
                        aria-label={`スライド ${index + 1}`}
                      />
                    ))}
                  </div>
                  <p className="mt-2 sm:mt-3 text-sm sm:text-base lg:text-lg text-gray-500">
                    {currentSlideIndex + 1} / {participants.length}
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-6 sm:gap-8 lg:gap-10 max-w-5xl mx-auto px-4">
            {matchPairs.map((pair, index) => (
              <div
                key={`${pair.participantId}-${pair.matchedParticipantId}`}
                className="relative w-full group"
                style={{
                  animation: `fadeInUp 0.6s ease-out ${index * 0.1}s both`
                }}
              >
                {/* グラスモーフィズム背景 */}
                <div 
                  className="relative rounded-3xl overflow-hidden backdrop-blur-xl transition-all duration-500"
                  style={{
                    background: pair.isTopScore 
                      ? 'linear-gradient(135deg, rgba(255, 215, 0, 0.15) 0%, rgba(255, 140, 0, 0.15) 100%)'
                      : 'linear-gradient(135deg, rgba(255, 255, 255, 0.1) 0%, rgba(255, 255, 255, 0.05) 100%)',
                    border: pair.isTopScore
                      ? '2px solid rgba(255, 215, 0, 0.4)'
                      : '1px solid rgba(255, 255, 255, 0.2)',
                    boxShadow: pair.isTopScore
                      ? '0 20px 60px rgba(255, 215, 0, 0.3), 0 0 40px rgba(255, 140, 0, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.3)'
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
                    {pair.isTopScore && (
                      <div className="text-center mb-4 sm:mb-6">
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
                      </div>
                    )}

                    <div className="flex flex-row items-center justify-center gap-3 sm:gap-4 md:gap-6 lg:gap-12">
                      {/* 参加者1 */}
                      <div className="flex flex-col items-center flex-shrink-0">
                        <div className="relative mb-3 sm:mb-4">
                          <div 
                            className="rounded-full overflow-hidden transition-transform duration-300 group-hover:scale-105"
                            style={{
                              width: 'clamp(70px, 15vw, 140px)',
                              height: 'clamp(70px, 15vw, 140px)',
                              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25), inset 0 0 0 2px rgba(255, 255, 255, 0.3)',
                            }}
                          >
                            {pair.participantImage ? (
                              <img
                                src={pair.participantImage}
                                alt={pair.participantName}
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
                                  {pair.participantName.charAt(0)}
                                </span>
                              </div>
                            )}
                          </div>
                          {pair.isTopScore && (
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
                          {pair.participantName}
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
                                background: `conic-gradient(from 0deg, rgba(255, 107, 107, 0.3) 0%, rgba(255, 159, 64, 0.3) ${pair.score}%, rgba(255, 255, 255, 0.1) ${pair.score}%)`,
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
                                {Math.round(pair.score)}%
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 参加者2 */}
                      <div className="flex flex-col items-center flex-shrink-0">
                        <div className="relative mb-3 sm:mb-4">
                          <div 
                            className="rounded-full overflow-hidden transition-transform duration-300 group-hover:scale-105"
                            style={{
                              width: 'clamp(70px, 15vw, 140px)',
                              height: 'clamp(70px, 15vw, 140px)',
                              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25), inset 0 0 0 2px rgba(255, 255, 255, 0.3)',
                            }}
                          >
                            {pair.matchedParticipantImage ? (
                              <img
                                src={pair.matchedParticipantImage}
                                alt={pair.matchedParticipantName}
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
                                  {pair.matchedParticipantName.charAt(0)}
                                </span>
                              </div>
                            )}
                          </div>
                          {pair.isTopScore && (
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
                          {pair.matchedParticipantName}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

