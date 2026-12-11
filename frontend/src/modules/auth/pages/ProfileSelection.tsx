import { useAuth } from '../../../contexts/AuthContext';
import { Check, Users } from 'lucide-react';
import { useState, useEffect } from 'react';
import { getTeamUsers } from '../../../services/api';
import { PageLoader } from '../../../components/layout/PageLoader';

export const ProfileSelection = () => {
  const { selectProfile } = useAuth();
  const [profiles, setProfiles] = useState<{ id: string; name: string; avatar?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const team = await getTeamUsers();
        if (cancelled) return;
        const list = (Array.isArray(team) ? team : []).map((member: any) => ({
          id: member.id,
          name: member.name || member.full_name || member.email || 'Sin nombre',
          avatar: member.avatar_url || member.avatar,
        }));
        setProfiles(list);
      } catch {
        if (!cancelled) setLoadError('No se pudo cargar el equipo. Intenta recargar la página.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleSelect = (profile: { id: string; name: string; avatar?: string }) => {
    setSelected(profile.id);
    selectProfile(profile);
  };

  return (
    <div className="min-h-screen bg-dark-bg flex flex-col items-center justify-center p-6 antialiased">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-accent-500/10 via-dark-bg to-dark-bg pointer-events-none" />

      <div className="relative z-10 w-full max-w-4xl flex flex-col items-center">
        <h1 className="text-4xl md:text-5xl font-black text-white tracking-tighter mb-2">
          ¿Quién está utilizando el sistema?
        </h1>
        <p className="text-gray-400 font-medium tracking-wide mb-12 text-center">
          Selecciona tu perfil de equipo para continuar
        </p>

        {loading ? (
          <PageLoader sectionName="Equipo" />
        ) : loadError ? (
          <div className="px-5 py-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm font-medium">
            {loadError}
          </div>
        ) : profiles.length === 0 ? (
          <div className="flex flex-col items-center gap-3 text-gray-400">
            <Users className="w-10 h-10 opacity-40" />
            <p className="text-sm">No hay miembros registrados en esta organización.</p>
          </div>
        ) : (
          <div className="flex flex-wrap justify-center gap-6">
            {profiles.map((profile) => (
              <button
                key={profile.id}
                onClick={() => handleSelect(profile)}
                className={`group flex flex-col items-center gap-4 transition-all duration-300 outline-none cursor-pointer
                  hover:scale-105
                `}
              >
                <div className={`relative w-32 h-32 md:w-40 md:h-40 rounded-3xl flex items-center justify-center text-4xl font-black shadow-2xl transition-all duration-300 overflow-hidden
                  ${selected === profile.id ? 'bg-accent-500 text-black shadow-accent-500/20 scale-105' : 'bg-[#1c212b] text-white border-2 border-transparent group-hover:border-accent-500/50'}
                `}>
                  {profile.avatar ? (
                    <img src={profile.avatar} alt={profile.name} className="w-full h-full object-cover" />
                  ) : (
                    profile.name.charAt(0)
                  )}

                  {selected === profile.id && (
                    <div className="absolute -top-3 -right-3 w-8 h-8 bg-white dark:bg-accent-500 text-black dark:text-white rounded-full flex items-center justify-center shadow-lg border-2 border-dark-bg z-10">
                      <Check className="w-5 h-5" />
                    </div>
                  )}
                </div>
                <span className={`text-lg font-bold tracking-tight transition-colors duration-300
                  ${selected === profile.id ? 'text-accent-500' : 'text-gray-300 group-hover:text-white'}
                `}>
                  {profile.name}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
