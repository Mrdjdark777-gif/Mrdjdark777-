import {LegalPage,legalMetadata} from '@/components/legal/legal-page';
export const dynamic='force-dynamic';
// ?lang=ru|uk|ro|it|en — явный выбор языка; без него — язык телефона.
type Props={searchParams:Promise<{lang?:string|string[]}>};
export async function generateMetadata({searchParams}:Props){return legalMetadata('rules',(await searchParams).lang);}
export default async function RulesPage({searchParams}:Props){return <LegalPage kind="rules" lang={(await searchParams).lang}/>;}
