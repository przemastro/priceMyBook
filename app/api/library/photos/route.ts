import {withAppAccess} from '../../../../server/app-access.js';
import {env} from 'cloudflare:workers';
import {handleLibraryPhotos} from '../../../../server/library-handler.js';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>withAppAccess(request,env,handleLibraryPhotos);
export const PUT=(request:Request)=>withAppAccess(request,env,handleLibraryPhotos);
