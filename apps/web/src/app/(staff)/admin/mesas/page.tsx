import { redirect } from 'next/navigation';

/** La lista de mesas de la etapa 1 pasó a Salones y mesas. */
export default function Page() {
  redirect('/admin/salones');
}
