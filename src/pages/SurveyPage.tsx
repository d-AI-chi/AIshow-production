import { useState, useEffect, useRef } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Question {
  id: string;
  question_text: string;
  options: string[];
  order_index: number;
}

interface ChatMessage {
  id: string;
  type: 'question' | 'answer';
  speaker: 'groom' | 'bride' | 'user';
  text: string;
  questionId?: string;
  options?: string[];
  selectedOptionIndex?: number;
  timestamp: number;
}

interface SurveyPageProps {
  eventId: string;
  participantId: string;
  onComplete: () => void;
}

export function SurveyPage({ eventId, participantId, onComplete }: SurveyPageProps) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const displayedQuestionsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    loadQuestions();
  }, [eventId]);

  // チャットを自動スクロール
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages]);

  // 質問を順番に表示
  useEffect(() => {
    if (questions.length > 0 && currentQuestionIndex < questions.length) {
      const question = questions[currentQuestionIndex];
      
      // 既にこの質問が表示されているかチェック
      if (!displayedQuestionsRef.current.has(question.id)) {
        displayedQuestionsRef.current.add(question.id);
        const speaker = currentQuestionIndex % 2 === 0 ? 'groom' : 'bride';
        
        // 質問メッセージを追加
        const questionMessage: ChatMessage = {
          id: `question-${question.id}`,
          type: 'question',
          speaker,
          text: question.question_text,
          questionId: question.id,
          options: question.options,
          timestamp: Date.now(),
        };

        // 質問メッセージを適切な位置に挿入（order_indexに基づいて）
        setChatMessages((prev) => {
          const newMessages: ChatMessage[] = [];
          let inserted = false;
          
          for (let i = 0; i < prev.length; i++) {
            const msg = prev[i];
            
            // 質問メッセージの場合、order_indexを比較して適切な位置に挿入
            if (msg.type === 'question' && msg.questionId) {
              const msgQuestion = questions.find((q) => q.id === msg.questionId);
              if (msgQuestion && msgQuestion.order_index > question.order_index) {
                // 現在の質問より後の質問が見つかったら、その前に挿入
                if (!inserted) {
                  newMessages.push(questionMessage);
                  inserted = true;
                }
              }
            }
            
            newMessages.push(msg);
          }
          
          // 最後まで挿入されなかった場合（最後の質問の場合）
          if (!inserted) {
            newMessages.push(questionMessage);
          }
          
          return newMessages;
        });
      }
    }
  }, [questions, currentQuestionIndex]);

  const loadQuestions = async () => {
    try {
      const { data, error } = await supabase
        .from('questions')
        .select('*')
        .eq('event_id', eventId)
        .order('order_index');

      if (error) throw error;

      const loadedQuestions = data.map((q) => ({
        ...q,
        options: q.options as string[],
      }));
      setQuestions(loadedQuestions);
      
      // チャットメッセージと表示済み質問をリセット
      setChatMessages([]);
      displayedQuestionsRef.current.clear();
      setCurrentQuestionIndex(0);
    } catch (err) {
      console.error('Error loading questions:', err);
      setError('質問の読み込みに失敗しました。');
    } finally {
      setIsLoading(false);
    }
  };

  const handleAnswerSelect = (questionId: string, optionIndex: number) => {
    const question = questions.find((q) => q.id === questionId);
    if (!question) return;

    // 回答を保存
    setAnswers((prev) => ({
      ...prev,
      [questionId]: optionIndex,
    }));

    // 回答メッセージを作成
    const answerMessage: ChatMessage = {
      id: `answer-${questionId}-${optionIndex}-${Date.now()}`,
      type: 'answer',
      speaker: 'user',
      text: question.options[optionIndex],
      questionId,
      selectedOptionIndex: optionIndex,
      timestamp: Date.now(),
    };

    // チャットメッセージを更新：既存の回答を削除し、質問の直後に新しい回答を確実に挿入
    setChatMessages((prev) => {
      const newMessages: ChatMessage[] = [];
      let questionFound = false;
      const questionOrderIndex = question.order_index;

      for (let i = 0; i < prev.length; i++) {
        const msg = prev[i];
        
        // 質問メッセージを見つけたら、その直後に回答を挿入
        if (msg.type === 'question' && msg.questionId === questionId) {
          newMessages.push(msg);
          questionFound = true;
          
          // 質問の直後に回答を挿入
          newMessages.push(answerMessage);
          
          // 既存の回答メッセージをスキップ（削除）
          // 次の質問メッセージが見つかるまで、同じ質問の回答メッセージをスキップ
          let j = i + 1;
          while (j < prev.length) {
            const nextMsg = prev[j];
            // 同じ質問の回答メッセージはスキップ（削除）
            if (nextMsg.type === 'answer' && nextMsg.questionId === questionId) {
              j++;
              continue;
            }
            // 次の質問メッセージが見つかったら、ループを抜ける
            if (nextMsg.type === 'question') {
              break;
            }
            // その他のメッセージ（他の質問の回答など）はそのまま追加
            newMessages.push(nextMsg);
            j++;
          }
          
          // 次の質問メッセージ以降を処理
          i = j - 1; // ループの最後でi++されるので-1
          continue;
        } else if (msg.type === 'answer' && msg.questionId === questionId) {
          // 既存の回答メッセージはスキップ（削除）
          continue;
        } else {
          // その他のメッセージはそのまま追加
          newMessages.push(msg);
        }
      }

      // 質問が見つからなかった場合（理論上は起こらないが、念のため）
      if (!questionFound) {
        // order_indexに基づいて適切な位置に挿入
        let inserted = false;
        const finalMessages: ChatMessage[] = [];
        
        for (let i = 0; i < newMessages.length; i++) {
          const msg = newMessages[i];
          
          // 質問メッセージの場合、order_indexを比較
          if (msg.type === 'question' && msg.questionId) {
            const msgQuestion = questions.find((q) => q.id === msg.questionId);
            if (msgQuestion && msgQuestion.order_index > questionOrderIndex) {
              // 現在の質問より後の質問が見つかったら、その前に回答を挿入
              if (!inserted) {
                finalMessages.push(answerMessage);
                inserted = true;
              }
            }
          }
          
          finalMessages.push(msg);
        }
        
        // 最後まで挿入されなかった場合（最後の質問の場合）
        if (!inserted) {
          finalMessages.push(answerMessage);
        }
        
        return finalMessages;
      }

      return newMessages;
    });

    // 次の未回答の質問を表示（少し遅延を入れて自然な流れに）
    setTimeout(() => {
      // 回答を保存した状態で次の未回答の質問を探す
      const updatedAnswers = { ...answers, [questionId]: optionIndex };
      
      // 現在の質問のインデックスを取得
      const currentQuestionIdx = questions.findIndex((q) => q.id === questionId);
      
      // 現在の質問より後の未回答の質問を探す
      const nextUnansweredIndex = questions.findIndex((q, idx) => {
        return idx > currentQuestionIdx && !updatedAnswers[q.id];
      });
      
      if (nextUnansweredIndex !== -1) {
        setCurrentQuestionIndex(nextUnansweredIndex);
      } else if (currentQuestionIdx < questions.length - 1) {
        // 次の未回答の質問がない場合でも、最後の質問でない場合は次の質問に進む
        setCurrentQuestionIndex(currentQuestionIdx + 1);
      }
    }, 500);
  };

  const handleAnswerCancel = (questionId: string) => {
    // 回答を削除
    setAnswers((prev) => {
      const newAnswers = { ...prev };
      delete newAnswers[questionId];
      return newAnswers;
    });

    // 回答メッセージを削除（確実に削除するため、questionIdでフィルタリング）
    setChatMessages((prev) => {
      return prev.filter((msg) => {
        // 同じ質問の回答メッセージは削除
        if (msg.type === 'answer' && msg.questionId === questionId) {
          return false;
        }
        return true;
      });
    });

    // 質問を再度表示させない（displayedQuestionsRefは変更しない）
    // 選択肢は既に表示されている質問メッセージの条件（isAnswered === false）で表示される
  };

  const handleSubmit = async () => {
    if (Object.keys(answers).length < questions.length) {
      setError('すべての質問に回答してください。');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const answerRecords = Object.entries(answers).map(([questionId, optionIndex]) => ({
        participant_id: participantId,
        question_id: questionId,
        selected_option_index: optionIndex,
      }));

      const { error: insertError } = await supabase
        .from('answers')
        .insert(answerRecords);

      if (insertError) throw insertError;

      onComplete();
    } catch (err) {
      console.error('Error submitting answers:', err);
      setError('回答の送信に失敗しました。もう一度お試しください。');
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-rose-50 via-pink-50 to-red-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-rose-500 animate-spin" />
      </div>
    );
  }

  const progress = (Object.keys(answers).length / questions.length) * 100;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex flex-col relative overflow-hidden">
      {/* 背景エフェクト */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl animate-blob"></div>
        <div className="absolute top-3/4 right-1/4 w-96 h-96 bg-fuchsia-500/10 rounded-full blur-3xl animate-blob animation-delay-2000"></div>
        <div className="absolute bottom-1/4 left-1/2 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl animate-blob animation-delay-4000"></div>
      </div>

      {/* ヘッダー */}
      <div className="relative z-10 pt-6 pb-4 px-4 text-center border-b border-slate-700/50">
        <h1 className="text-2xl sm:text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-white to-fuchsia-300 mb-2" style={{
          textShadow: '0 0 20px rgba(0, 255, 255, 0.3), 0 0 40px rgba(255, 0, 255, 0.2)',
          letterSpacing: '0.05em'
        }}>
          アンケート
        </h1>
        <div className="w-full bg-slate-700/50 rounded-full h-1.5 max-w-xs mx-auto mb-2">
          <div
            className="bg-gradient-to-r from-cyan-400 via-fuchsia-500 to-purple-500 h-1.5 rounded-full transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="text-xs text-cyan-300">
          {Object.keys(answers).length} / {questions.length} 完了
        </p>
      </div>

      {/* チャットエリア */}
      <div
        ref={chatContainerRef}
        className="flex-1 overflow-y-auto px-4 py-6 space-y-4 relative z-10"
        style={{
          scrollBehavior: 'smooth',
        }}
      >
        {chatMessages.map((message, index) => {
          const isUser = message.speaker === 'user';
          const isGroom = message.speaker === 'groom';
          const isBride = message.speaker === 'bride';
          const isQuestion = message.type === 'question';
          const isAnswered = message.questionId && answers[message.questionId] !== undefined;
          const speakerFallbackLabel = isGroom ? 'かずま' : 'なお';
          const speakerPlaceholderColor = isGroom ? 'text-cyan-400/50' : 'text-fuchsia-400/50';
          const imageSrc = isGroom ? '/groom-default.jpg' : '/bride-default.jpg';

          return (
            <div key={message.id}>
              {/* メッセージ行 */}
              <div
                className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}
                style={{
                  animation: `fadeInUp 0.4s ease-out both`
                }}
              >
                {/* アイコン（質問の場合のみ） */}
                {!isUser && (
                  <div className="flex-shrink-0">
                    <div
                      className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full overflow-hidden shadow-lg relative ${
                        isGroom ? 'border-cyan-400' : 'border-fuchsia-400'
                      }`}
                      style={{
                        border: `2px solid ${isGroom ? 'rgba(0, 255, 255, 0.6)' : 'rgba(255, 0, 255, 0.6)'}`,
                        boxShadow: isGroom
                          ? '0 0 15px rgba(0, 255, 255, 0.4)'
                          : '0 0 15px rgba(255, 0, 255, 0.4)'
                      }}
                    >
                      <img
                        src={imageSrc}
                        alt={speakerFallbackLabel}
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
                            placeholder.className = 'placeholder w-full h-full flex items-center justify-center bg-slate-700/50';
                            placeholder.innerHTML = `<span class="${speakerPlaceholderColor} text-xs">${speakerFallbackLabel}</span>`;
                            parent.appendChild(placeholder);
                          }
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* メッセージバブル */}
                <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} max-w-[75%] sm:max-w-[65%]`}>
                  {!isUser && (
                    <span className={`text-xs mb-1 px-2 ${isGroom ? 'text-cyan-300' : 'text-fuchsia-300'}`}>
                      {isGroom ? 'かずま' : 'なお'}
                    </span>
                  )}
                  <div
                    className={`px-4 py-2.5 sm:px-5 sm:py-3 rounded-2xl ${
                      isUser
                        ? 'bg-gradient-to-br from-green-500 to-emerald-600 text-white rounded-br-sm cursor-pointer hover:opacity-90 active:opacity-75 transition-opacity'
                        : isGroom
                        ? 'bg-gradient-to-br from-cyan-500/30 to-cyan-600/30 border border-cyan-400/30 text-cyan-100 rounded-bl-sm'
                        : 'bg-gradient-to-br from-fuchsia-500/30 to-fuchsia-600/30 border border-fuchsia-400/30 text-fuchsia-100 rounded-bl-sm'
                    } backdrop-blur-sm shadow-lg relative`}
                    style={{
                      animation: `bubbleIn 0.3s ease-out both`
                    }}
                    onClick={isUser && message.questionId ? () => handleAnswerCancel(message.questionId) : undefined}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm sm:text-base leading-relaxed flex-1">{message.text}</p>
                      {isUser && message.questionId && (
                        <span className="text-xs text-white/70 whitespace-nowrap ml-2">タップで取り消し</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* 回答選択肢（質問メッセージの場合、右側に表示） */}
              {isQuestion && message.options && !isAnswered && (
                <div className="flex justify-end w-full mt-3 mb-2 px-2">
                  <div className="space-y-2 w-full max-w-[75%] sm:max-w-[65%]">
                    {message.options.map((option, optionIndex) => (
                      <button
                        key={optionIndex}
                        onClick={() => message.questionId && handleAnswerSelect(message.questionId, optionIndex)}
                        className="w-full text-left px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl border-2 border-green-500/50 bg-green-500/20 text-green-100 hover:border-green-400 hover:bg-green-500/30 active:bg-green-500/40 transition-all duration-200 text-sm sm:text-base shadow-lg touch-manipulation"
                        style={{
                          animation: `fadeInUp 0.3s ease-out ${(optionIndex + 1) * 100}ms both`,
                          WebkitTapHighlightColor: 'transparent'
                        }}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* フッター（送信ボタン） */}
      <div className="relative z-10 border-t border-slate-700/50 bg-slate-900/80 backdrop-blur-sm px-4 py-4">
        {error && (
          <div className="mb-3 bg-red-500/20 border border-red-400/50 text-red-200 px-4 py-2 rounded-lg text-sm">
            {error}
          </div>
        )}
        <button
          onClick={handleSubmit}
          disabled={isSubmitting || Object.keys(answers).length < questions.length}
          className="w-full bg-gradient-to-r from-cyan-500 via-fuchsia-500 to-purple-500 hover:from-cyan-400 hover:via-fuchsia-400 hover:to-purple-400 text-white font-bold py-3 px-6 rounded-xl transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/40"
          style={{
            textShadow: '0 0 10px rgba(0, 0, 0, 0.5)'
          }}
        >
          {isSubmitting ? '送信中...' : '回答を送信'}
        </button>
      </div>
    </div>
  );
}
