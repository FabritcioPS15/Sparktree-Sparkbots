import { FaInstagram } from 'react-icons/fa6';
import { SocialConnectionConfig } from '../components/SocialConnectionConfig';

export const InstagramConfig = () => (
  <SocialConnectionConfig
    platform="instagram"
    title="Instagram"
    accountLabel="Conectar Instagram"
    description="Recibe los mensajes directos de tu cuenta profesional en la bandeja del CRM."
    icon={FaInstagram}
    requirements={[
      'Vincula tu cuenta profesional de Instagram a una página de Facebook.',
      'Inicia sesión en Facebook como administrador de esa página.',
      'Selecciona la cuenta de Instagram y autoriza el acceso a sus mensajes.',
    ]}
  />
);
