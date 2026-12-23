import { FaTiktok } from 'react-icons/fa';
import { SocialConnectionConfig } from '../components/SocialConnectionConfig';

export const TikTokConfig = () => (
  <SocialConnectionConfig
    platform="tiktok"
    title="TikTok"
    accountLabel="Cuenta de empresa"
    description="La autorización de TikTok aún no está habilitada. Puedes preparar tu cuenta para recibir mensajes directos."
    icon={FaTiktok}
    requirements={[
      'Usa una cuenta de TikTok Business.',
      'Activa los mensajes directos para todos.',
    ]}
    availability="Esta integración no está disponible en EE. UU., el Espacio Económico Europeo, Suiza ni Reino Unido."
    messagingNote="Responde dentro de las 48 horas posteriores a la última interacción. Este canal no admite envíos masivos."
  />
);
