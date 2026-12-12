import {LegalPage,legalMetadata} from '@/components/legal/legal-page';
export const dynamic='force-dynamic';
// ?lang=en — английская политика для Galaxy Store; ?lang=ru|uk|ro|it — явный выбор.
type Props={searchParams:Promise<{lang?:string|string[]}>};
export async function generateMetadata({searchParams}:Props){return legalMetadata('privacy',(await searchParams).lang);}
export default async function PrivacyPage({searchParams}:Props){return <LegalPage kind="privacy" lang={(await searchParams).lang}/>;}
