import { Injectable, Logger } from '@nestjs/common';
import { TypeMessage } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SanitizationService } from '../common/services/sanitization.service';
import { PRIVILEGED_ROLES } from '../common/services/canal-access.service';

interface CreateMessageDto {
  canalId: string;
  auteurId: string;
  contenu: string;
  type: string;
  parentId?: string;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  private userRooms = new Map<string, Map<string, string>>(); // socketId -> {canalId -> userId}

  constructor(
    private prisma: PrismaService,
    private sanitization: SanitizationService,
  ) {}

  async canAccessCanal(userId: string, canalId: string): Promise<boolean> {
    const canal = await this.prisma.canal.findUnique({
      where: { id: canalId },
      include: { espace: true },
    });

    if (!canal || !canal.estActif) return false;

    // Public canal
    if (canal.estPublic) return true;

    // Admins globaux: meme regle que l'acces HTTP (CanalAccessService)
    const acteur = await this.prisma.utilisateur.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (acteur && PRIVILEGED_ROLES.includes(acteur.role)) return true;

    // Check if user is member
    const member = await this.prisma.canalMembre.findUnique({
      where: {
        canalId_utilisateurId: {
          canalId,
          utilisateurId: userId,
        },
      },
    });

    // Un membre archive (parti du canal) n'a plus acces
    return !!member && !member.estArchive;
  }

  async createMessage(dto: CreateMessageDto) {
    // Sanitize content to prevent XSS
    const sanitizedContent = this.sanitization.sanitizeHtml(dto.contenu);

    return this.prisma.message.create({
      data: {
        canalId: dto.canalId,
        auteurId: dto.auteurId,
        contenu: sanitizedContent,
        type: dto.type as TypeMessage,
        parentId: dto.parentId,
      },
      include: {
        auteur: {
          select: {
            id: true,
            profil: {
              select: {
                prenom: true,
                nom: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });
  }

  markMessagesAsRead(messageIds: string[], userId: string) {
    // Implementation depends on your read receipt logic
    this.logger.log(
      `Messages ${messageIds.join(', ')} marked as read by ${userId}`,
    );
  }

  addUserToRoom(socketId: string, canalId: string, userId: string) {
    if (!this.userRooms.has(socketId)) {
      this.userRooms.set(socketId, new Map());
    }
    this.userRooms.get(socketId)!.set(canalId, userId);
  }

  removeUserFromRoom(socketId: string, canalId: string) {
    const rooms = this.userRooms.get(socketId);
    if (rooms) {
      rooms.delete(canalId);
    }
  }

  removeUserFromAllRooms(socketId: string) {
    this.userRooms.delete(socketId);
  }

  getOnlineUsersInCanal(canalId: string): string[] {
    const users: string[] = [];
    for (const rooms of this.userRooms.values()) {
      if (rooms.has(canalId)) {
        users.push(rooms.get(canalId)!);
      }
    }
    return users;
  }
}
