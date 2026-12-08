import {withAppAccess} from '../../../../server/app-access.js';
import {env} from 'cloudflare:workers';
import {handleDraft} from '../../../../server/draft-handler.js';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>withAppAccess(request,env,handleDraft);
export const PUT=(request:Request)=>withAppAccess(request,env,handleDraft);
