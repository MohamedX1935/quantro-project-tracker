import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Clock, Calendar, CheckCircle, XCircle, MessageSquare, ArrowUpRight } from "lucide-react";
import { useExtensionRequests, type ExtensionRequest } from "@/hooks/useExtensionRequests";
import { toast } from "@/hooks/use-toast";

interface ExtensionRequestsManagerProps {
  onUpdated?: () => void;
}

const ExtensionRequestsManager = ({ onUpdated }: ExtensionRequestsManagerProps) => {
  const navigate = useNavigate();
  const { requests, updateExtensionRequest } = useExtensionRequests();
  const [selectedRequest, setSelectedRequest] = useState<ExtensionRequest | null>(null);
  const [isResponseDialogOpen, setIsResponseDialogOpen] = useState(false);
  const [adminResponse, setAdminResponse] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleApprove = async (requestId: string) => {
    setIsSubmitting(true);
    try {
      const success = await updateExtensionRequest(
        requestId,
        "Approuvée",
        "Demande de prolongation approuvée."
      );
      if (success) {
        onUpdated?.();
        toast({
          title: "Demande approuvée",
          description: "La demande de prolongation a été approuvée et l'échéance mise à jour.",
        });
      }
    } catch {
      toast({
        title: "Erreur",
        description: "Impossible d'approuver la demande.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReject = (request: ExtensionRequest) => {
    setSelectedRequest(request);
    setAdminResponse("");
    setIsResponseDialogOpen(true);
  };

  const handleSendResponse = async () => {
    if (!adminResponse.trim()) {
      toast({
        title: "Réponse requise",
        description: "Veuillez préciser le motif du rejet.",
        variant: "destructive",
      });
      return;
    }

    if (!selectedRequest) return;
    setIsSubmitting(true);
    try {
      const success = await updateExtensionRequest(selectedRequest.id, "Rejetée", adminResponse);
      if (success) {
        onUpdated?.();
        toast({
          title: "Demande rejetée",
          description: "Le collaborateur a été informé avec votre réponse explicative.",
        });
        setAdminResponse("");
        setIsResponseDialogOpen(false);
        setSelectedRequest(null);
      }
    } catch {
      toast({
        title: "Erreur",
        description: "Impossible de rejeter la demande.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "En attente":
        return "border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]";
      case "Approuvée":
        return "border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]";
      case "Rejetée":
        return "border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]";
      default:
        return "border-[#DDD8CE] bg-[#EFECE6] text-[#57534E]";
    }
  };

  const formatEmployee = (req: ExtensionRequest) => {
    if (req?.employee?.first_name && req?.employee?.last_name) {
      return `${req.employee.first_name} ${req.employee.last_name}`;
    }
    return req?.employee?.username || `Collaborateur`;
  };

  const pendingCount = requests.filter((r) => r.status === "En attente").length;

  return (
    <div className="space-y-6">
      <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
        <CardHeader className="border-b border-[#EFECE6]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center font-display text-lg font-semibold text-[#181715]">
              <Clock className="mr-2 h-5 w-5 text-[#C84B31]" />
              Demandes de prolongation ({requests.length})
            </CardTitle>
            {pendingCount > 0 && (
              <Badge className="rounded-[4px] border border-[#ECC6BC] bg-[#FBF1EE] font-mono text-xs font-medium text-[#B43622] hover:bg-[#FBF1EE]">
                {pendingCount} en attente d’arbitrage
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          {requests.length > 0 ? (
            <div className="space-y-4">
              {requests.map((request) => (
                <div
                  key={request.id}
                  className={`rounded-[6px] border p-4 transition-colors ${
                    request.status === "En attente"
                      ? "border-[#EAD4B0] border-l-4 border-l-[#B87314] bg-[#FFFCF7]"
                      : "border-[#E3DFD7] bg-[#FAF9F6]"
                  }`}
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-display text-sm font-semibold text-[#181715]">
                        {request.task?.title || "Tâche non trouvée"}
                      </h4>
                      <Badge
                        className={`rounded-[4px] border text-[11px] font-medium hover:bg-transparent ${getStatusBadge(request.status)}`}
                      >
                        {request.status}
                      </Badge>
                    </div>
                    {request.task?.project?.id && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          navigate(
                            `/project/${request.task?.project?.id}?tab=tasks&taskId=${request.task_id}&from=extensions`
                          )
                        }
                        className="h-7 rounded-[5px] border-[#D6D1C7] bg-white px-2.5 text-xs text-[#181715] hover:border-[#C84B31] hover:text-[#C84B31]"
                      >
                        Voir la tâche
                        <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>

                  <div className="mb-3 grid grid-cols-1 gap-2 text-xs text-[#6E6963] md:grid-cols-2">
                    <div className="space-y-1">
                      <div>
                        Collaborateur : <strong className="text-[#181715]">{formatEmployee(request)}</strong>
                      </div>
                      <div>
                        Projet : <strong className="text-[#181715]">{request.task?.project?.name || "Non défini"}</strong>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div>
                        Extension demandée :{" "}
                        <strong className="font-mono text-[#C84B31]">
                          {request.requested_extension || "Non précisée"}
                        </strong>
                      </div>
                      <div className="flex items-center font-mono-num">
                        <Calendar className="mr-1.5 h-3.5 w-3.5 text-[#8E8982]" />
                        Soumise le {new Date(request.created_at).toLocaleDateString("fr-FR")}
                      </div>
                    </div>
                  </div>

                  <div className="mb-3">
                    <p className="mb-1 font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                      Justification
                    </p>
                    <p className="rounded-[5px] border border-[#E3DFD7] bg-white p-3 text-sm text-[#2D2A26]">
                      {request.reason}
                    </p>
                  </div>

                  {request.admin_response && (
                    <div className="mb-3 rounded-[5px] border border-[#DDD8CE] bg-[#F6F4EF] p-3">
                      <p className="mb-1 font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                        Votre réponse
                      </p>
                      <p className="text-sm text-[#181715]">{request.admin_response}</p>
                    </div>
                  )}

                  {request.status === "En attente" && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#EFECE6] pt-3">
                      <Button
                        size="sm"
                        disabled={isSubmitting}
                        onClick={() => handleApprove(request.id)}
                        className="h-8 rounded-[5px] bg-[#1E5641] text-xs font-medium text-[#F6F4EF] hover:bg-[#174332]"
                      >
                        <CheckCircle className="mr-1.5 h-3.5 w-3.5" />
                        Approuver
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isSubmitting}
                        onClick={() => handleReject(request)}
                        className="h-8 rounded-[5px] border-[#E8B4A8] bg-white text-xs font-medium text-[#8F2816] hover:bg-[#FCECE9]"
                      >
                        <XCircle className="mr-1.5 h-3.5 w-3.5" />
                        Rejeter
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-[6px] border border-[#DDD8CE] bg-[#F6F4EF]">
                <Clock className="h-6 w-6 text-[#8E8982]" />
              </div>
              <h3 className="font-display text-base font-semibold text-[#181715]">
                Aucune demande de prolongation
              </h3>
              <p className="mt-1 text-sm text-[#6E6963]">
                Les nouvelles demandes sur vos projets apparaîtront ici.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isResponseDialogOpen} onOpenChange={setIsResponseDialogOpen}>
        <DialogContent className="rounded-[6px] border-[#DDD8CE] bg-white sm:max-w-md">
          <DialogHeader className="border-b border-[#EFECE6] pb-3">
            <DialogTitle className="font-display text-lg text-[#181715]">
              Rejeter la demande
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6963]">
              Expliquez au collaborateur pourquoi cette prolongation n’est pas accordée.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-sm">
            <div className="rounded-[5px] border border-[#EFECE6] bg-[#FAF9F6] p-3 text-xs text-[#44403B]">
              <div>
                <strong>Tâche :</strong> {selectedRequest?.task?.title}
              </div>
              <div className="mt-1">
                <strong>Collaborateur :</strong> {selectedRequest ? formatEmployee(selectedRequest) : "Collaborateur"}
              </div>
            </div>
            <Textarea
              placeholder="Indiquez le motif du refus ou proposez une organisation alternative..."
              value={adminResponse}
              onChange={(e) => setAdminResponse(e.target.value)}
              rows={4}
              className="rounded-[5px] border-[#D6D1C7]"
            />
          </div>

          <DialogFooter className="border-t border-[#EFECE6] pt-3">
            <Button
              variant="outline"
              onClick={() => setIsResponseDialogOpen(false)}
              className="rounded-[5px] border-[#D6D1C7]"
            >
              Annuler
            </Button>
            <Button
              disabled={isSubmitting}
              onClick={handleSendResponse}
              className="rounded-[5px] bg-[#B43622] text-xs text-[#F6F4EF] hover:bg-[#8F2816]"
            >
              <MessageSquare className="mr-1.5 h-3.5 w-3.5" />
              Envoyer le refus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ExtensionRequestsManager;
