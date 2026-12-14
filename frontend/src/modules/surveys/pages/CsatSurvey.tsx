import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Star, CheckCircle2, Clock, AlertCircle, MessageSquareHeart } from 'lucide-react';
import { getPublicSurvey, submitPublicSurvey } from '../../../services/api';
import { Button } from '../../../components/ui/Button';

/**
 * H6 — Página pública de encuesta CSAT.
 * Accesible sin sesión en /survey/:token. El token UUID es la credencial.
 */
export function CsatSurvey() {
  const { token = '' } = useParams();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [done, setDone] = useState<{ already: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const surveyQuery = useQuery({
    queryKey: ['public-csat', token],
    queryFn: () => getPublicSurvey(token),
    retry: false,
    staleTime: 30_000,
  });

  const submitMutation = useMutation({
    mutationFn: () => submitPublicSurvey(token, { rating, comment: comment.trim() || undefined }),
    onSuccess: (data) => setDone({ already: data.alreadyResponded }),
    onError: (e: any) => {
      const msg = e?.response?.data?.error;
      setError(
        msg === 'encuesta_cerrada' ? 'Esta encuesta ya no está disponible.'
        : msg === 'rating_invalido' ? 'Selecciona una calificación válida.'
        : 'No pudimos registrar tu respuesta. Inténtalo de nuevo.'
      );
    },
  });

  const view = surveyQuery.data;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="h-10 w-10 rounded-xl bg-accent-500/10 flex items-center justify-center">
              <MessageSquareHeart className="h-5 w-5 text-accent-500" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
                {view?.status === 'pending' && view.organizationName ? `¿Cómo fue tu experiencia con ${view.organizationName}?` : 'Tu opinión nos importa'}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">Califica la atención que recibiste</p>
            </div>
          </div>

          {surveyQuery.isLoading && (
            <div className="py-10 text-center text-sm text-slate-500">Cargando encuesta…</div>
          )}

          {surveyQuery.isError && (
            <div className="py-8 text-center">
              <AlertCircle className="h-8 w-8 text-rose-500 mx-auto mb-3" />
              <p className="text-sm text-slate-600 dark:text-slate-300">No pudimos cargar la encuesta.</p>
              <p className="text-xs text-slate-400 mt-1">Verifica que el enlace sea correcto e inténtalo de nuevo.</p>
            </div>
          )}

          {view?.status === 'invalid' && (
            <div className="py-8 text-center">
              <AlertCircle className="h-8 w-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm text-slate-600 dark:text-slate-300">Este enlace no es válido o ya no existe.</p>
            </div>
          )}

          {view?.status === 'unavailable' && (
            <div className="py-8 text-center">
              <AlertCircle className="h-8 w-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm text-slate-600 dark:text-slate-300">Las encuestas no están disponibles en este momento.</p>
            </div>
          )}

          {view?.status === 'expired' && (
            <div className="py-8 text-center">
              <Clock className="h-8 w-8 text-amber-500 mx-auto mb-3" />
              <p className="text-sm text-slate-600 dark:text-slate-300">Esta encuesta ha expirado. ¡Gracias por tu interés!</p>
            </div>
          )}

          {view?.status === 'responded' && !done && (
            <div className="py-8 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">¡Gracias por tu calificación!</p>
              {view.rating != null && (
                <div className="flex justify-center gap-1 mt-3">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className={`h-5 w-5 ${s <= (view.rating || 0) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
                  ))}
                </div>
              )}
            </div>
          )}

          {(done || view?.status === 'pending') && !done && (
            <div>
              <div className="flex justify-center gap-2 mb-6">
                {[1, 2, 3, 4, 5].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onMouseEnter={() => setHover(s)}
                    onMouseLeave={() => setHover(0)}
                    onClick={() => setRating(s)}
                    className="p-1 transition-transform hover:scale-110"
                    aria-label={`${s} estrellas`}
                  >
                    <Star
                      className={`h-9 w-9 transition-colors ${s <= (hover || rating) ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600'}`}
                    />
                  </button>
                ))}
              </div>

              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                maxLength={1000}
                rows={3}
                placeholder="Cuéntanos más (opcional)"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-4 py-3 text-sm text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-accent-500/40 resize-none"
              />

              {error && <p className="mt-3 text-xs text-rose-600 dark:text-rose-400">{error}</p>}

              <Button
                variant="primary"
                className="w-full mt-4"
                isLoading={submitMutation.isPending}
                disabled={rating === 0}
                onClick={() => submitMutation.mutate()}
              >
                Enviar calificación
              </Button>
            </div>
          )}

          {done && (
            <div className="py-8 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {done.already ? 'Ya habías enviado tu calificación. ¡Gracias!' : '¡Gracias por tu calificación!'}
              </p>
            </div>
          )}
        </div>
        <p className="text-center text-xs text-slate-400 mt-4">Encuesta de satisfacción · SparkBots</p>
      </div>
    </div>
  );
}

export default CsatSurvey;
