import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle, Info, RefreshCw } from 'lucide-react';
import { FaFacebook, FaFacebookMessenger, FaInstagram } from 'react-icons/fa';
import { FaInstagram as FaInstagram6 } from 'react-icons/fa6';
import { Loader } from '../../../components/ui/Loader';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageBody } from '../../../components/layout/PageBody';
import { PageContainer } from '../../../components/layout/PageContainer';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { useConnections } from '../../../contexts/ConnectionsContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import {
  completeMetaOAuthConnection,
  getMetaOAuthGrant,
  MetaOAuthPage,
  MetaPlatform,
} from '../../../services/api';
import { cn } from '../../../utils/cn';

export const MetaOAuthCallback = () => {
  const navigate = useNavigate();
  const { addNotification } = useNotifications();
  const { refreshConnections } = useConnections();
  const initialized = useRef(false);
  const [platform, setPlatform] = useState<MetaPlatform>('facebook_messenger');
  const [pages, setPages] = useState<MetaOAuthPage[]>([]);
  const [selectedPageId, setSelectedPageId] = useState('');
  const [grantToken, setGrantToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const grantToken = params.get('grant') || '';
    const callbackError = params.get('error') || '';
    const callbackPlatform = params.get('platform');
    if (callbackPlatform === 'instagram' || callbackPlatform === 'facebook_messenger') {
      setPlatform(callbackPlatform);
    }
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);

    if (callbackError) {
      setError(callbackError);
      setLoading(false);
      return;
    }
    if (!grantToken) {
      setError('No encontramos una autorización activa. Vuelve a conectar la cuenta con Facebook.');
      setLoading(false);
      return;
    }

    void getMetaOAuthGrant(grantToken)
      .then(result => {
        setPlatform(result.platform);
        setPages(result.pages);
        setGrantToken(grantToken);
        setSelectedPageId(result.pages[0]?.id || '');
      })
      .catch((err: any) => {
        setError(err?.response?.data?.error || err?.message || 'No se pudo validar la autorización.');
      })
      .finally(() => setLoading(false));
  }, []);

  const handleComplete = async () => {
    if (!grantToken || !selectedPageId) return;
    setCompleting(true);
    try {
      const result = await completeMetaOAuthConnection(grantToken, selectedPageId);
      await refreshConnections();
      addNotification({
        type: 'success',
        title: platform === 'instagram' ? 'Instagram conectado' : 'Messenger conectado',
        message: `${result.connection.displayName} quedó autorizado y vinculado.`,
      });
      navigate(platform === 'instagram' ? '/instagram-config' : '/facebook-config', { replace: true });
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'No se pudo completar la conexión.');
      await refreshConnections();
      setCompleting(false);
    }
  };

  const Icon = platform === 'instagram' ? FaInstagram6 : FaFacebookMessenger;
  const configRoute = platform === 'instagram' ? '/instagram-config' : '/facebook-config';

  return (
    <PageContainer>
      <PageHeader
        title="Autorización con"
        highlight="Facebook"
        description="Selecciona el recurso real que deseas conectar."
        icon={FaFacebook}
      />
      <PageBody>
        <div className="max-w-3xl mx-auto space-y-4">
          {loading ? (
            <div className="min-h-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/30 flex flex-col items-center justify-center gap-4">
              <Loader size="md" />
              <p className="text-sm font-semibold text-slate-500">Validando la autorización con Meta...</p>
            </div>
          ) : error ? (
            <div className="p-6 rounded-2xl border border-red-200 dark:border-red-900/40 bg-white dark:bg-slate-900/30 text-center">
              <Info className="w-10 h-10 text-red-500 mx-auto mb-4" />
              <h2 className="text-xl font-black text-slate-900 dark:text-white mb-2">No se pudo completar la autorización</h2>
              <p className="text-sm text-slate-500 max-w-xl mx-auto mb-5">{error}</p>
              <Link to={configRoute} className="inline-flex h-11 px-6 items-center justify-center gap-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl text-xs font-bold uppercase tracking-wider">
                <RefreshCw className="w-4 h-4" /> Intentar nuevamente
              </Link>
            </div>
          ) : (
            <>
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/30 shadow-sm">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                    <Icon size={22} />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-slate-900 dark:text-white">
                      {platform === 'instagram' ? 'Selecciona una cuenta de Instagram' : 'Selecciona una Página de Facebook'}
                    </h2>
                    <p className={LIST_SECONDARY}>Estos recursos fueron devueltos por Meta para tu usuario.</p>
                  </div>
                </div>

                <div className="space-y-3">
                  {pages.map(page => {
                    const picture = platform === 'instagram' ? page.instagramAccount?.picture || page.picture : page.picture;
                    const subtitle = platform === 'instagram'
                      ? `${page.instagramAccount?.username ? `@${page.instagramAccount.username.replace(/^@/, '')} · ` : ''}Página: ${page.name}`
                      : `ID: ${page.id}`;
                    return (
                      <button
                        key={page.id}
                        type="button"
                        onClick={() => setSelectedPageId(page.id)}
                        className={cn(
                          'w-full p-4 rounded-xl border-2 text-left transition-all flex items-center gap-4',
                          selectedPageId === page.id
                            ? 'border-blue-500 bg-blue-500/5'
                            : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-800/30',
                        )}
                      >
                        {picture ? (
                          <img src={picture} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                            <Icon size={22} />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className={`${LIST_PRIMARY} truncate`}>{platform === 'instagram' ? page.instagramAccount?.name || page.instagramAccount?.username || page.name : page.name}</p>
                          <p className={`${LIST_SECONDARY} truncate`}>{subtitle}</p>
                        </div>
                        {selectedPageId === page.id && <CheckCircle className="w-5 h-5 text-blue-500 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <Link to={configRoute} className="h-11 px-5 flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-bold uppercase tracking-wider">
                  Cancelar
                </Link>
                <button onClick={handleComplete} disabled={!selectedPageId || completing}
                  className="flex-1 h-11 flex items-center justify-center gap-2 bg-[#1877F2] hover:bg-[#166fe5] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50">
                  {completing ? <><Loader size="xs" /> Conectando...</> : <>Confirmar y conectar <ArrowRight className="w-4 h-4" /></>}
                </button>
              </div>
            </>
          )}
        </div>
      </PageBody>
    </PageContainer>
  );
};
