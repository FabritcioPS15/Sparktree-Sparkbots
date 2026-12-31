import { createClient } from '@supabase/supabase-js';
import 'dotenv/config';
const supabase = createClient(process.env.SUPABASE_URL || '', process.env.SUPABASE_SERVICE_ROLE_KEY || '');
(async () => {
  const { error } = await supabase.from('flows').select('icon').limit(1);
  console.log(error ? `NO icon column: ${error.message}` : 'icon column EXISTS');
})();
