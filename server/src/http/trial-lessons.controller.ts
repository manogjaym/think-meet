import { Body, Controller, Get, Param, Post, Req, Res } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import type { Request, Response } from 'express'
import { TrialLessons } from '../trial-lessons'
import type { PublicUser } from '../types'
import { CurrentUser, Public } from './auth-guard'

@ApiTags('service')
@Controller('api/v1')
export class TrialLessonsController {
  constructor(private readonly trials: TrialLessons) {}

  @Post('trial-lessons')
  create(@CurrentUser() user: PublicUser, @Body() body: unknown) {
    return this.trials.create(user, body)
  }

  @Get('lessons/:id/trial-link')
  link(@CurrentUser() user: PublicUser, @Param('id') id: string) {
    return this.trials.link(id, user)
  }

  @Post('lessons/:id/trial-link/rotate')
  rotate(@CurrentUser() user: PublicUser, @Param('id') id: string) {
    return this.trials.rotateLink(id, user)
  }

  @Public()
  @Get('trial/:token')
  info(@Param('token') token: string, @Req() req: Request) {
    return this.trials.info(token, req)
  }

  @Public()
  @Post('trial/:token/enter')
  enter(@Param('token') token: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.trials.enter(token, req, res)
  }
}
