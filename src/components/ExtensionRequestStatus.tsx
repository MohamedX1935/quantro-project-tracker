import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Clock, CheckCircle, XCircle, MessageSquare } from "lucide-react";
import { useExtensionRequests } from "@/hooks/useExtensionRequests";

const ExtensionRequestStatus = () => {
  const { requests, isLoading } = useExtensionRequests();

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

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "Approuvée":
        return <CheckCircle className="h-3.5 w-3.5" />;
      case "Rejetée":
        return <XCircle className="h-3.5 w-3.5" />;
      default:
        return <Clock className="h-3.5 w-3.5" />;
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-12 font-mono text-xs uppercase tracking-[0.14em] text-[#6E6963]">
        Chargement des demandes...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="rounded-[6px] border border-[#DDD8CE] bg-white shadow-none">
        <CardHeader className="border-b border-[#EFECE6]">
          <CardTitle className="flex items-center font-display text-lg font-semibold text-[#181715]">
            <MessageSquare className="mr-2 h-5 w-5 text-[#C84B31]" />
            Mes demandes de prolongation ({requests.length})
          </CardTitle>
        </CardHeader>

        <CardContent className="pt-5">
          {requests.length > 0 ? (
            <div className="space-y-4">
              {requests.map((request) => (
                <div
                  key={request.id}
                  className={`rounded-[6px] border p-4 ${
                    request.status === "En attente"
                      ? "border-[#EAD4B0] border-l-4 border-l-[#B87314] bg-[#FFFCF7]"
                      : "border-[#E3DFD7] bg-[#FAF9F6]"
                  }`}
                >
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <h4 className="font-display text-sm font-semibold text-[#181715]">
                      {request.task?.title || "Tâche non trouvée"}
                    </h4>
                    <Badge
                      className={`inline-flex items-center gap-1 rounded-[4px] border text-[11px] font-medium hover:bg-transparent ${getStatusBadge(request.status)}`}
                    >
                      {getStatusIcon(request.status)}
                      {request.status}
                    </Badge>
                  </div>

                  <div className="mb-3 grid grid-cols-1 gap-2 text-xs text-[#6E6963] md:grid-cols-2">
                    <div className="space-y-1">
                      <div>
                        Extension demandée :{" "}
                        <strong className="font-mono text-[#C84B31]">
                          {request.requested_extension || "Non précisée"}
                        </strong>
                      </div>
                      <div className="font-mono-num">
                        Soumise le {new Date(request.created_at).toLocaleDateString("fr-FR")}
                      </div>
                    </div>
                    <div>
                      Projet :{" "}
                      <strong className="text-[#181715]">
                        {request.task?.project?.name || "Non défini"}
                      </strong>
                    </div>
                  </div>

                  <div className="mb-3">
                    <p className="mb-1 font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                      Votre justification
                    </p>
                    <p className="rounded-[5px] border border-[#E3DFD7] bg-white p-3 text-sm text-[#2D2A26]">
                      {request.reason}
                    </p>
                  </div>

                  {request.admin_response && (
                    <div className="rounded-[5px] border border-[#DDD8CE] bg-[#F6F4EF] p-3">
                      <p className="mb-1 font-mono text-[10.5px] uppercase tracking-wider text-[#6E6963]">
                        Réponse du responsable
                      </p>
                      <p className="text-sm text-[#181715]">{request.admin_response}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-[6px] border border-[#DDD8CE] bg-[#F6F4EF]">
                <MessageSquare className="h-6 w-6 text-[#8E8982]" />
              </div>
              <h3 className="font-display text-base font-semibold text-[#181715]">
                Aucune demande envoyée
              </h3>
              <p className="mt-1 text-sm text-[#6E6963]">
                Vos demandes de report d’échéance apparaîtront ici.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default ExtensionRequestStatus;
