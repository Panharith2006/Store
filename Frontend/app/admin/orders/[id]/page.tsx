import { AdminLayout } from "@/components/admin/admin-layout"
import { AdminOrderDetails } from "@/components/admin/admin-order-details"

export default function AdminOrderDetailPage({ params }: { params: { id: string } }) {
	const { id } = params
	return (
		<AdminLayout>
			<AdminOrderDetails orderId={id} />
		</AdminLayout>
	)
}
