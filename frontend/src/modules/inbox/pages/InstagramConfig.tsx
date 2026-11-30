import { FaInstagram } from 'react-icons/fa6';
import { MetaConnectionConfig } from '../components/MetaConnectionConfig';

export const InstagramConfig = () => (
  <MetaConnectionConfig
    platform="instagram"
    title="Conecta tu cuenta de"
    highlight="Instagram"
    description="Autoriza tu cuenta profesional y gestiona mensajes desde el inbox."
    icon={FaInstagram}
    requirements={[
      'Tu cuenta de Instagram debe ser profesional y estar vinculada a una Página de Facebook.',
      'Debes ser administrador de la Página de Facebook vinculada.',
      'La aplicación debe tener acceso a mensajes de Instagram.',
    ]}
  />
);
