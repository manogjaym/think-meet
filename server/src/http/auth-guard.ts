import { CanActivate, createParamDecorator, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'
import { Auth } from '../auth'
import { ApiError } from '../errors'
import type { PublicUser } from '../types'

const PUBLIC_ROUTE = 'thinkmeet:public'
export type AuthenticatedRequest = Request & { user: PublicUser; scopedLessonId?: string | null }

/** classroom.trial-lesson: a guest session can only touch endpoints for its single assigned lesson. */
export function isAllowedForScopedGuest(method: string, path: string, query: Record<string, unknown>, lessonId: string): boolean {
  const verb = method.toUpperCase() === 'HEAD' ? 'GET' : method.toUpperCase()
  if (verb === 'GET' && path === '/api/v1/auth/me') return true
  if (verb === 'POST' && path === '/api/v1/auth/logout') return true
  const prefix = `/api/v1/lessons/${lessonId}`
  if (verb === 'GET' && (path === prefix || path === `${prefix}/prejoin` || path === `${prefix}/snapshot`)) return true
  if (verb === 'POST' && (path === `${prefix}/join` || path === `${prefix}/connected` || path === `${prefix}/leave`)) return true
  if ((verb === 'PUT' || verb === 'DELETE') && path.startsWith(`${prefix}/waiting/`) && /^[0-9a-f-]{36}$/i.test(path.slice(`${prefix}/waiting/`.length))) return true
  if (verb === 'GET' && /^\/api\/v1\/materials\/[0-9a-f-]{36}\/content$/i.test(path) && query.lessonId === lessonId) return true
  return false
}

/** Opts a handler or controller out of the global session check. Every other HTTP route requires login. */
export const Public = () => SetMetadata(PUBLIC_ROUTE, true)

/** The session user that AuthGuard resolved for this request. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): PublicUser => {
  const user = context.switchToHttp().getRequest<Partial<AuthenticatedRequest>>().user
  if (!user) throw new ApiError('UNAUTHENTICATED', '로그인이 필요합니다.', 401)
  return user
})

/** Registered before the feature gate, so an anonymous request gets 401 rather than a feature error. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: Auth, private readonly reflector: Reflector) {}
  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [context.getHandler(), context.getClass()])) return true
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const resolved = typeof this.auth.session === 'function' ? await this.auth.session(req) : { user: await this.auth.user(req), scopedLessonId: null }
    req.user = resolved.user
    req.scopedLessonId = resolved.scopedLessonId
    if (resolved.scopedLessonId && !isAllowedForScopedGuest(req.method, req.path, (req.query || {}) as Record<string, unknown>, resolved.scopedLessonId)) {
      throw new ApiError('FORBIDDEN', '무료체험 수업에서만 이용할 수 있어요.', 403)
    }
    return true
  }
}

/** Rejects non-teachers before a large upload body is parsed (guards run before interceptors). */
@Injectable()
export class TeacherUploadGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>()
    if (user?.role !== 'teacher') throw new ApiError('FORBIDDEN', '선생님만 이용할 수 있습니다.', 403)
    return true
  }
}
