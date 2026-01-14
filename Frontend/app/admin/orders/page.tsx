import { AdminLayout } from "@/components/admin/admin-layout"
import { OrderManagementTable } from "@/components/admin/order-management-table"

export default function AdminOrdersPage() {
  return (
    <AdminLayout>
      <OrderManagementTable />
    </AdminLayout>
  )
}
