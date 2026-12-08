-- DropForeignKey
ALTER TABLE "branch_product_availability" DROP CONSTRAINT "branch_product_availability_branch_id_fkey";

-- DropForeignKey
ALTER TABLE "branch_product_availability" DROP CONSTRAINT "branch_product_availability_product_id_fkey";

-- AddForeignKey
ALTER TABLE "branch_product_availability" ADD CONSTRAINT "branch_product_availability_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_product_availability" ADD CONSTRAINT "branch_product_availability_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
