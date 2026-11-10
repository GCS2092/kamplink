-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "dossier_id" TEXT;

-- CreateTable
CREATE TABLE "document_dossiers" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "parent_id" TEXT,
    "canal_id" TEXT,
    "proprietaire_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_dossiers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "document_dossiers_canal_id_parent_id_idx" ON "document_dossiers"("canal_id", "parent_id");

-- CreateIndex
CREATE INDEX "document_dossiers_proprietaire_id_parent_id_idx" ON "document_dossiers"("proprietaire_id", "parent_id");

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_dossier_id_fkey" FOREIGN KEY ("dossier_id") REFERENCES "document_dossiers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_dossiers" ADD CONSTRAINT "document_dossiers_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "document_dossiers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_dossiers" ADD CONSTRAINT "document_dossiers_canal_id_fkey" FOREIGN KEY ("canal_id") REFERENCES "canaux"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_dossiers" ADD CONSTRAINT "document_dossiers_proprietaire_id_fkey" FOREIGN KEY ("proprietaire_id") REFERENCES "utilisateurs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

