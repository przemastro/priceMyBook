import {withAppAccess} from '../../../../server/app-access.js';
import {env} from 'cloudflare:workers';
import {handleLibraryMigration} from '../../../../server/library-migration.js';
export const dynamic='force-dynamic';
export const POST=(request:Request)=>withAppAccess(request,env,handleLibraryMigration);
