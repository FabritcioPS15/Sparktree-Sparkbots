import { FaFacebookMessenger } from 'react-icons/fa';
import { MetaConnectionConfig } from '../components/MetaConnectionConfig';

export const FacebookConfig = () => (
  <MetaConnectionConfig
    platform="facebook_messenger"
    title="Conexión de"
    highlight="Messenger"
    description="Autoriza una Página de Facebook para recibir y responder mensajes."
    icon={FaFacebookMessenger}
    requirements={[
      'Debes ser administrador de una Página de Facebook.',
      'La Página debe tener Messenger habilitado.',
      'Debes autorizar los permisos de mensajería y administración de la Página.',
    ]}
  />
);
