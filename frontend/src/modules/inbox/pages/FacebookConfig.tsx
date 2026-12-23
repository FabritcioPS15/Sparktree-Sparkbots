import { FaFacebookMessenger } from 'react-icons/fa';
import { SocialConnectionConfig } from '../components/SocialConnectionConfig';

export const FacebookConfig = () => (
  <SocialConnectionConfig
    platform="facebook_messenger"
    title="Messenger"
    accountLabel="Conectar Messenger"
    description="Responde desde el CRM a quienes escriban a tu página de Facebook."
    icon={FaFacebookMessenger}
    requirements={[
      'Inicia sesión en Facebook con una cuenta que administre la página.',
      'Selecciona la página que tiene Messenger habilitado.',
      'Autoriza el acceso a los mensajes y a la administración de la página.',
    ]}
  />
);
