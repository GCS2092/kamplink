import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

// Route accessible sans token Firebase (AuthGuard global la laisse passer)
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
