import React, { useState, useEffect, useRef } from 'react';
import {
  Plus, Trash2, FileText, Calendar, CheckCircle2, AlertCircle,
  Loader2, IndianRupee, RefreshCw, CloudUpload, Table2, PenLine,
  Eye, Download, X, Paperclip
} from 'lucide-react';

const ZOHO_BASE_URL = 'https://crm.zoho.in';
const MAX_FILES = 5;

// ─── helpers ─────────────────────────────────────────────────────────────────

const emptyRow = () => ({
  id: Date.now() + Math.random(),
  type: 'supply', // Changed from 'pod' to 'supply'
  invoiceDate: '',
  poNumber: "",
  invoiceNumber: '',
  invoiceAmount: '',
  files: [],
  status: '',
  isNew: true,
});

const formatINR = (val) =>
  val != null && val !== '' ? `₹${Number(val).toLocaleString('en-IN')}` : '—';

const parseFileField = (field) => {
  if (!field) return [];
  const arr = Array.isArray(field) ? field : [field];
  return arr
    .filter(Boolean)
    .map(f => {
      if (typeof f === 'string') return { fileName: f, downloadUrl: null, previewUrl: null, fileSize: '' };
      const prefix = (url) => (url ? `${ZOHO_BASE_URL}${url}` : null);
      return {
        fileName: f.file_Name || '',
        downloadUrl: prefix(f.download_Url),
        previewUrl: prefix(f.preview_Url),
        fileSize: f.file_Size || '',
        fileExt: f.extn || '',
        fileId: f.file_Id || '',
      };
    });
};

// ─── sub-components ───────────────────────────────────────────────────────────

const FilePills = ({ files }) => {
  if (!files?.length) return <span className="text-slate-400">No file</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {files.map((f, i) => (
        <div key={i} className="inline-flex items-center gap-1 bg-slate-100 rounded-md px-2 py-0.5 text-[11px] text-slate-600 max-w-[160px]">
          <Paperclip className="w-3 h-3 flex-shrink-0 text-slate-400" />
          <span className="truncate" title={f.fileName}>{f.fileName}</span>
          {f.fileSize && <span className="text-slate-400 whitespace-nowrap text-[10px]">{f.fileSize}</span>}
          {f.previewUrl && (
            <a href={f.previewUrl} target="_blank" rel="noopener noreferrer"
              className="text-slate-400 hover:text-blue-600 transition-colors" title="Preview">
              <Eye className="w-3 h-3" />
            </a>
          )}
          {f.downloadUrl && (
            <a href={f.downloadUrl} target="_blank" rel="noopener noreferrer"
              className="text-slate-400 hover:text-emerald-600 transition-colors" title="Download">
              <Download className="w-3 h-3" />
            </a>
          )}
        </div>
      ))}
    </div>
  );
};

const MultiFileInput = ({ rowId, files, onChange }) => {
  const inputRef = useRef();
  const remaining = MAX_FILES - files.length;

  const handleAdd = (e) => {
    const selected = Array.from(e.target.files || []);
    const combined = [...files, ...selected].slice(0, MAX_FILES);
    onChange(rowId, combined);
    e.target.value = '';
  };

  const handleRemove = (idx) => {
    onChange(rowId, files.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-1.5">
      {files.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {files.map((f, i) => (
            <span key={i}
              className="inline-flex items-center gap-1 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-md px-2 py-0.5 text-[11px] max-w-[140px]">
              <Paperclip className="w-3 h-3 flex-shrink-0" />
              <span className="truncate" title={f.name}>{f.name}</span>
              <button type="button" onClick={() => handleRemove(i)}
                className="text-emerald-500 hover:text-rose-500 transition-colors">
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      {remaining > 0 && (
        <label className="flex items-center gap-2 border border-dashed border-slate-300 hover:border-slate-400 bg-white rounded-lg px-3 py-2 text-xs text-slate-500 hover:text-slate-700 cursor-pointer transition-all">
          <CloudUpload className="w-3.5 h-3.5 flex-shrink-0" />
          <span>{files.length === 0 ? 'Choose files' : `Add more (${remaining} left)`}</span>
          <input
            ref={inputRef}
            type="file"
            multiple
            onChange={handleAdd}
            className="hidden"
          />
        </label>
      )}
      {files.length >= MAX_FILES && (
        <p className="text-[10px] text-amber-600">Max {MAX_FILES} files reached.</p>
      )}
    </div>
  );
};

// ─── main component ───────────────────────────────────────────────────────────

export default function App() {
  let bomid = 0;
  bomid = window?.BOMID;
  const [fetchedRows, setFetchedRows] = useState([]);
  const [newRows, setNewRows] = useState([emptyRow()]);
  const [activeTab, setActiveTab] = useState('table');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [notification, setNotification] = useState({ type: '', message: '' });

  // ── SEPARATED PO AMOUNTS STATE ──
  const [supplyPoAmount, setSupplyPoAmount] = useState('');
  const [supplyPoFetched, setSupplyPoFetched] = useState(false);

  const [installPoAmount, setInstallPoAmount] = useState('');
  const [installPoFetched, setInstallPoFetched] = useState(false);

  // ── notifications ──────────────────────────────────────────────────────────

  const showNotification = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification({ type: '', message: '' }), 7000);
  };


  // ── fetch ──────────────────────────────────────────────────────────────────

  const fetchDataFromZoho = async (parentId) => {
    console.log("Fetching data for BOMID:", parentId);
    if (!parentId) return;
    setIsFetching(true);
    try {
      // Fetch Related records
      const response = await window.ZOHO.CRM.API.getRelatedRecords({
        Entity: "Deals", RecordID: parentId, RelatedList: "POD", page: 1, per_page: 50,
      });

      // Fetch separate PO values from Deal
      const dealResponse = await window.ZOHO.CRM.API.getRecord({
        Entity: "Deals", RecordID: parentId,
      });

      // if (dealResponse?.data?.[0]) {
      //   const deal = dealResponse.data[0];

      //   // Supply PO Mapping (Falls back to old PO fields if specific ones don't exist)
      //   // const fetchedSupply = deal.Supply_PO_Value || deal.PO_Amount || deal.Total_PO_Value || '';
      //   // if (fetchedSupply) {
      //   //   setSupplyPoAmount(String(fetchedSupply));
      //   //   setSupplyPoFetched(true);
      //   // }

      //   // // Installation PO Mapping
      //   // const fetchedInstall = deal.Installation_PO_Value || deal.Installation_Amount || deal.Installation_PO_Amount || '';
      //   // if (fetchedInstall) {
      //   //   setInstallPoAmount(String(fetchedInstall));
      //   //   setInstallPoFetched(true);
      //   // }
      // }

      if (response?.data?.length > 0) {
        const parsed = response.data.map(item => {
          const isSupplyType = item.Nature === 'Supply' || item.Nature === 'Supply';

          // Match the fields dynamically based on record nature
          const supplyFiles = parseFileField(item.Upload_POD || item.Upload_Supply);
          const mbFiles = parseFileField(item.Upload_Signed_MB);
          const allFiles = isSupplyType ? supplyFiles : mbFiles;

          return {
            id: item.id,
            type: isSupplyType ? 'supply' : 'installation',
            invoiceDate: item.Invoice_Date || '',
            poNumber: item.PO_Number || "",
            status: item.Status || "",
            invoiceNumber: item.Invoice_Number || '',
            invoiceAmount: item.Invoice_Amount ? String(item.Invoice_Amount) : '',
            filesParsed: allFiles,
            files: [],
            isNew: false,
          };
        });

        setFetchedRows(parsed);
        setActiveTab('table');
        showNotification('success', `${parsed.length} records loaded successfully.`);
      } else {
        setFetchedRows([]);
        setActiveTab('form');
        showNotification('info', 'No existing records found. Add new entries below.');
      }
    } catch (err) {
      console.error("Fetch error:", err);
      setActiveTab('form');
      showNotification('error', 'Failed to load records.');
    } finally {
      setIsFetching(false);
    }
  };

  //Cost Sheet Data get
  const fetchCostsheetDataFromZoho = async (dealId) => {
    try {
      const [costSheetRes, importCostSheetRes] = await Promise.all([
        window.ZOHO.CRM.API.searchRecord({
          Entity: "Cost_Sheet",
          Type: "criteria",
          Query: `(Deal_Name:equals:${dealId}) and (Layout:equals:911594000009731001) and (Status:equals:Approved)`
        }),
        window.ZOHO.CRM.API.searchRecord({
          Entity: "Cost_Sheet_Import",
          Type: "criteria",
          Query: `(Deals:equals:${dealId}) and (Layout:equals:911594000009734747) and (Status:equals:Approved)`
        })
      ]);

      let costSheetData = null;
      let isOtherCostSheet = false;
      let isImportCostSheet = false;

      if (costSheetRes?.data?.length) {
        costSheetData = costSheetRes.data[0];
        isOtherCostSheet = true;
      } else if (importCostSheetRes?.data?.length) {
        costSheetData = importCostSheetRes.data[0];
        isImportCostSheet = true;
      }

      if (!costSheetData) {
        console.log("No Approved Cost Sheet Found");
        return;
      }

      console.log("Selected Cost Sheet:", costSheetData);

      let totalSupply = 0;
      let totalInstallation = 0;

      if (isOtherCostSheet) {
        totalSupply =
          (Number(costSheetData?.Ex_Works_Including_WPS_Margin_Amount) || 0) +
          (Number(costSheetData?.PO_Value_Supply_Import) || 0);

        totalInstallation =
          (Number(costSheetData?.PO_Value_Local_Charges) || 0) +
          (Number(costSheetData?.PO_Value_Local_Charges_Import) || 0);
      }
      if (isImportCostSheet) {
        totalSupply =
          (Number(costSheetData?.PO_value_Supply) || 0) +
          (Number(costSheetData?.PO_Value_Supply_Import) || 0);

        totalInstallation =
          (Number(costSheetData?.PO_value_Installation) || 0) +
          (Number(costSheetData?.PO_Value_Local_Charges_Import) || 0);
      }

      console.log({
        totalSupply,
        totalInstallation,
      });

      setSupplyPoAmount(totalSupply);
      setInstallPoAmount(totalInstallation);

    } catch (error) {
      console.error("Error fetching Cost Sheet:", error);
    }
  };

  useEffect(() => {
    setTimeout(() => {
      bomid = window?.BOMID;
      if (bomid) {
        fetchDataFromZoho(bomid);
        fetchCostsheetDataFromZoho(bomid);
      }
    }, 1000);
  }, []);

  // ── new-row helpers ────────────────────────────────────────────────────────

  const handleInputChange = (id, field, value) =>
    setNewRows(prev => prev.map(r => r.id === id ? { ...r, [field]: value } : r));

  const handleFilesChange = (rowId, filesArray) =>
    setNewRows(prev => prev.map(r => r.id === rowId ? { ...r, files: filesArray } : r));

  const addNewRow = () => setNewRows(prev => [...prev, emptyRow()]);
  const removeNewRow = (id) => {
    console.log("Attempting to remove row with ID:", id);
    if (newRows.length === 1) { showNotification('error', 'At least one row is required.'); return; }
    setNewRows(prev => prev.filter(r => r.id !== id));
  };
  const removeFetchedRow = async (id) => {
    console.log("Attempting to fetch cancel record with ID:", id);
    try {
      await window.ZOHO.CRM.API.updateRecord({
        Entity: "POD",
        APIData: {
          id,
          Status: "Cancel"
        },
        Trigger: ["workflow"]
      });

      setFetchedRows(prev => prev.filter(row => row.id !== id));

      showNotification(
        "success",
        "Record marked as Cancelled successfully."
      );
    } catch (error) {
      console.error("Cancel Error:", error);
      showNotification(
        "error",
        "Failed to cancel the record."
      );
    }
  };

  // ── SEPARATED CALCULATIONS & VALIDATIONS ───────────────────────────────────

  // 1. Supply Calculations
  // const supplyNewTotal = newRows.filter(r => r.type === 'supply').reduce((sum, r) => sum + (parseFloat(r.invoiceAmount) || 0), 0);
  // const supplyFetchedTotal = fetchedRows.filter(r => r.type === 'supply').reduce((sum, r) => sum + (parseFloat(r.invoiceAmount) || 0), 0);
  // const supplyGrandTotal = supplyNewTotal + supplyFetchedTotal;
  // const supplyPoVal = parseFloat(supplyPoAmount) || 0;
  // const isSupplyOverPO = supplyPoVal > 0 && supplyGrandTotal > supplyPoVal;

  // // 2. Installation Calculations
  // const installNewTotal = newRows.filter(r => r.type === 'installation').reduce((sum, r) => sum + (parseFloat(r.invoiceAmount) || 0), 0);
  // const installFetchedTotal = fetchedRows.filter(r => r.type === 'installation').reduce((sum, r) => sum + (parseFloat(r.invoiceAmount) || 0), 0);
  // const installGrandTotal = installNewTotal + installFetchedTotal;
  // const installPoVal = parseFloat(installPoAmount) || 0;
  // const isInstallOverPO = installPoVal > 0 && installGrandTotal > installPoVal;

  // const dynamicOverLimit = isSupplyOverPO || isInstallOverPO;

  const isActiveRecord = (row) => {
    const status = (row?.status || "").trim().toLowerCase();
    return status !== "cancel" && status !== "cancelled";
  };

  // Supply Calculations
  const supplyNewTotal = newRows
    .filter((r) => r.type === "supply")
    .reduce((sum, r) => sum + (Number(r.invoiceAmount) || 0), 0);

  const supplyFetchedTotal = fetchedRows
    .filter(
      (r) =>
        r.type === "supply" &&
        isActiveRecord(r)
    )
    .reduce((sum, r) => sum + (Number(r.invoiceAmount) || 0), 0);

  const supplyGrandTotal =
    supplyNewTotal + supplyFetchedTotal;

  const supplyPoVal =
    Number(supplyPoAmount) || 0;

  const isSupplyOverPO =
    supplyPoVal > 0 &&
    supplyGrandTotal > supplyPoVal;


  // Installation Calculations
  const installNewTotal = newRows
    .filter((r) => r.type === "installation")
    .reduce((sum, r) => sum + (Number(r.invoiceAmount) || 0), 0);

  const installFetchedTotal = fetchedRows
    .filter(
      (r) =>
        r.type === "installation" &&
        isActiveRecord(r)
    )
    .reduce((sum, r) => sum + (Number(r.invoiceAmount) || 0), 0);

  const installGrandTotal =
    installNewTotal + installFetchedTotal;

  const installPoVal =
    Number(installPoAmount) || 0;

  const isInstallOverPO =
    installPoVal > 0 &&
    installGrandTotal > installPoVal;


  // Overall Validation
  const dynamicOverLimit =
    isSupplyOverPO || isInstallOverPO;
  // ── submit ─────────────────────────────────────────────────────────────────

  const handleZohoSubmit = async (e) => {
    e.preventDefault();

    if (isSupplyOverPO) {
      showNotification('error', `Supply invoice amount ${formatINR(supplyGrandTotal)} exceeds Supply PO limit ${formatINR(supplyPoVal)}.`);
      return;
    }
    if (isInstallOverPO) {
      showNotification('error', `Installation invoice amount ${formatINR(installGrandTotal)} exceeds Installation PO limit ${formatINR(installPoVal)}.`);
      return;
    }

    setIsSubmitting(true);
    showNotification('info', 'Uploading files and saving records to CRM...');

    try {
      for (const row of newRows) {
        if (!row.invoiceNumber || !row.invoiceAmount || !row.invoiceDate) {
          throw new Error("Please fill in all required fields before submitting.");
        }

        const uploadedFileIds = [];
        for (const file of row.files) {
          if (window.ZOHO) {
            const uploadResult = await window.ZOHO.CRM.API.uploadFile({
              CONTENT_TYPE: "multipart",
              PARTS: [{ headers: { "Content-Disposition": "file;" }, content: "__FILE__" }],
              FILE: { fileParam: "content", file },
            });
            if (uploadResult?.data?.[0]) {
              uploadedFileIds.push(uploadResult.data[0].details.id);
            }
          }
        }

        const zohoPayload = {
          Nature: row.type === 'supply' ? 'Supply' : 'Installation', // Submits as 'Supply' or 'Installation' depending on your Zoho CRM picklist options
          Invoice_Date: row.invoiceDate,
          Po_Number: row.poNumber,
          Invoice_Number: row.invoiceNumber,
          Name: row.invoiceNumber,
          Invoice_Amount: parseFloat(row.invoiceAmount) || 0,
          Deal: { id: bomid },
        };

        if (uploadedFileIds.length > 0) {
          const fieldKey = row.type === 'supply' ? 'Upload_POD' : 'Upload_Signed_MB';
          zohoPayload[fieldKey] = uploadedFileIds.map(fid => ({ file_id: fid }));
        }

        if (window.ZOHO) {
          await window.ZOHO.CRM.API.insertRecord({
            Entity: "POD", APIData: zohoPayload, Trigger: ["workflow"],
          });
        } else {
          console.log("Mock submit payload:", zohoPayload);
        }
      }

      showNotification('success', `${newRows.length} record(s) saved successfully.`);
      setNewRows([emptyRow()]);
      if (bomid) await fetchDataFromZoho(bomid);

    } catch (err) {
      console.error("Submit error:", err);
      showNotification('error', err.message || 'An error occurred while saving.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const supplyPending = Math.max(0, supplyPoVal - supplyGrandTotal).toFixed(2);

  const installPending = Math.max(0, installPoVal - installGrandTotal).toFixed(2);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans antialiased p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-5">

        {/* Notification */}
        {notification.message && (
          <div className={`flex items-center gap-3 border rounded-xl p-4 text-sm font-medium
            ${notification.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' :
              notification.type === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' :
                'bg-blue-50 border-blue-200 text-blue-800'}`}>
            {notification.type === 'success' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-600" /> :
              notification.type === 'error' ? <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" /> :
                <Loader2 className="w-4 h-4 flex-shrink-0 text-blue-600 animate-spin" />}
            {notification.message}
          </div>
        )}

        {/* Main card */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">

          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-sm font-semibold text-slate-900">Supply &amp; Installation</h1>
              <p className="text-xs text-slate-500 mt-0.5">Manage separate supply and installation invoice workflows.</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setActiveTab('table')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all
                  ${activeTab === 'table' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                <Table2 className="w-3.5 h-3.5" />
                Existing Overview ({fetchedRows.length})
              </button>
              <button type="button" onClick={() => setActiveTab('form')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all
                  ${activeTab === 'form' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                <PenLine className="w-3.5 h-3.5" />
                Add Entry ({newRows.length})
              </button>
              <button type="button" onClick={() => fetchDataFromZoho(bomid)} disabled={isFetching}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-700 hover:border-slate-300 transition-all" title="Refresh">
                <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* SEPARATED TRACKING BOXES GRID */}
          <div className="p-4 bg-slate-50/30 border-b border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">

            {/* Box A: Supply Summary */}
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded uppercase tracking-wider">
                    Supply
                  </span>
                  <sup className={`text-xs font-bold ${supplyPending <= 0
                    ? "text-rose-600"
                    : "text-emerald-600"
                    }`}>
                    {supplyPending}
                  </sup></div>
                {supplyPoFetched && <span className="text-[10px] text-slate-400 italic">CRM Managed</span>}
              </div>
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <label className="block text-[10px] font-medium text-slate-400 uppercase">Supply PO Value</label>
                  <div className="relative">
                    <IndianRupee className="w-3 h-3 text-slate-400 absolute left-2 top-2 pointer-events-none" />
                    <input type="number" value={supplyPoAmount} onChange={e => setSupplyPoAmount(e.target.value)} readOnly={true} placeholder="0.00"
                      className={`pl-6 pr-2 py-1 text-xs rounded-md border text-slate-700 focus:outline-none w-32 ${supplyPoFetched ? 'bg-slate-50 border-slate-200 text-slate-500 cursor-not-allowed' : 'bg-white border-slate-200 focus:border-blue-400'}`} />
                  </div>
                </div>
                <div className="text-right text-xs space-y-0.5 text-slate-500">
                  <div>Existing: <span className="font-mono font-medium text-slate-700">{formatINR(supplyFetchedTotal)}</span></div>
                  <div>New Adds: <span className="font-mono font-medium text-slate-700">{formatINR(supplyNewTotal)}</span></div>
                  <div className={`font-semibold font-mono px-1.5 py-0.5 rounded text-[11px] mt-1 inline-block ${isSupplyOverPO ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                    Total: {formatINR(supplyGrandTotal)}
                  </div>
                </div>
              </div>
              {isSupplyOverPO && (
                <p className="text-[10px] text-rose-600 font-medium">⚠️ Supply limit breached by {formatINR(supplyGrandTotal - supplyPoVal)}</p>
              )}
            </div>

            {/* Box B: Installation Summary */}
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded uppercase tracking-wider">
                    Installation
                  </span>
                  <sup className={`text-xs font-bold ${installPending <= 0
                    ? "text-rose-600"
                    : "text-emerald-600"
                    }`}>
                    {installPending}
                  </sup></div>
                {installPoFetched && <span className="text-[10px] text-slate-400 italic">CRM Managed</span>}
              </div>
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <label className="block text-[10px] font-medium text-slate-400 uppercase">Install PO Value</label>
                  <div className="relative">
                    <IndianRupee className="w-3 h-3 text-slate-400 absolute left-2 top-2 pointer-events-none" />
                    <input type="number" value={installPoAmount} onChange={e => setInstallPoAmount(e.target.value)} readOnly={true} placeholder="0.00"
                      className={`pl-6 pr-2 py-1 text-xs rounded-md border text-slate-700 focus:outline-none w-32 ${installPoFetched ? 'bg-slate-50 border-slate-200 text-slate-500 cursor-not-allowed' : 'bg-white border-slate-200 focus:border-blue-400'}`} />
                  </div>
                </div>
                <div className="text-right text-xs space-y-0.5 text-slate-500">
                  <div>Existing: <span className="font-mono font-medium text-slate-700">{formatINR(installFetchedTotal)}</span></div>
                  <div>New Adds: <span className="font-mono font-medium text-slate-700">{formatINR(installNewTotal)}</span></div>
                  <div className={`font-semibold font-mono px-1.5 py-0.5 rounded text-[11px] mt-1 inline-block ${isInstallOverPO ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                    Total: {formatINR(installGrandTotal)}
                  </div>
                </div>
              </div>
              {isInstallOverPO && (
                <p className="text-[10px] text-rose-600 font-medium">⚠️ Install limit breached by {formatINR(installGrandTotal - installPoVal)}</p>
              )}
            </div>

          </div>

          {/* ── TABLE TAB ── */}
          {activeTab === 'table' && (
            <div className="overflow-x-auto">
              {isFetching ? (
                <div className="flex items-center justify-center gap-2 py-16 text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span className="text-sm">Loading deal matrix...</span>
                </div>
              ) : fetchedRows.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-2">
                  <FileText className="w-8 h-8 opacity-40" />
                  <p className="text-sm">No synchronized invoice attachments found.</p>
                  <button type="button" onClick={() => setActiveTab('form')}
                    className="mt-2 text-xs text-blue-600 hover:underline font-medium">
                    Create entries →
                  </button>
                </div>
              ) : (
                <table className="w-full text-xs text-slate-700">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      {['#', 'Category', 'PO Number', 'Invoice Date', 'Invoice Number', 'Amount', 'Files Attached', 'Status', 'Action'].map(h => (
                        <th key={h} className="px-4 py-3 text-left font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {fetchedRows.map((row, i) => (
                      <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3 text-slate-400 font-mono">{i + 1}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold
                            ${row.type === 'supply' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'}`}>
                            {row.type === 'supply' ? 'Supply' : 'Installation'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono">
                          {row.poNumber || "—"}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">{row.invoiceDate || '—'}</td>
                        <td className="px-4 py-3 font-mono tracking-wide">{row.invoiceNumber || '—'}</td>
                        <td className="px-4 py-3 font-semibold text-emerald-700 font-mono">{formatINR(row.invoiceAmount)}</td>
                        <td className="px-4 py-3 max-w-[240px]">
                          <FilePills files={row.filesParsed} />
                        </td>
                        <td className="px-4 py-3 font-mono tracking-wide">{row.status || '—'}</td>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => removeFetchedRow(row.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-all">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* ── FORM TAB ── */}
          {activeTab === 'form' && (
            <form onSubmit={handleZohoSubmit}>
              <div className="p-5 space-y-5 max-h-[55vh] overflow-y-auto">
                {newRows.map((row, index) => (
                  <div key={row.id}
                    className="relative border border-slate-100 bg-slate-50/40 hover:bg-slate-50 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-start transition-colors pt-6">
                    <span className="absolute -top-2.5 left-3 px-2 py-0.5 bg-white border border-slate-200 text-[10px] font-bold text-slate-500 rounded-md">
                      Row #{index + 1}
                    </span>

                    {/* Category Selector */}
                    <div className="md:col-span-2">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Category</label>
                      <select value={row.type} onChange={e => handleInputChange(row.id, 'type', e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all cursor-pointer">
                        <option value="supply">Supply</option>
                        <option value="installation">Installation</option>
                      </select>
                    </div>

                    {/* Invoice Date */}
                    <div className="md:col-span-2">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Invoice Date</label>
                      <div className="relative">
                        <Calendar className="w-3 h-3 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                        <input type="date" required value={row.invoiceDate}
                          onChange={e => handleInputChange(row.id, 'invoiceDate', e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all" />
                      </div>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        PO Number
                      </label>

                      <input
                        type="text"
                        required
                        placeholder="PO-001"
                        value={row.poNumber}
                        onChange={(e) =>
                          handleInputChange(row.id, "poNumber", e.target.value)
                        }
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                      />
                    </div>

                    {/* Invoice Number */}
                    <div className="md:col-span-2">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Invoice Number</label>
                      <div className="relative">
                        <FileText className="w-3 h-3 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                        <input type="text" required placeholder="INV-2026-001" value={row.invoiceNumber}
                          onChange={e => handleInputChange(row.id, 'invoiceNumber', e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-2 text-xs font-mono text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all" />
                      </div>
                    </div>

                    {/* Invoice Amount */}
                    <div className="md:col-span-2">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Amount (excl. GST)</label>
                      <div className="relative">
                        <IndianRupee className="w-3 h-3 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                        <input type="number" required min="0" step="0.01" placeholder="0.00" value={row.invoiceAmount}
                          onChange={e => handleInputChange(row.id, 'invoiceAmount', e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-2 text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all" />
                      </div>
                    </div>

                    {/* Dropzone Mapping */}
                    <div className="md:col-span-3">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        {row.type === 'supply' ? 'Supply Document Files' : 'Signed MB Files'} (max {MAX_FILES})
                      </label>
                      <MultiFileInput rowId={row.id} files={row.files} onChange={handleFilesChange} />
                    </div>

                    {/* Delete Action */}
                    <div className="md:col-span-1 flex justify-end pt-5">
                      <button type="button" onClick={() => removeNewRow(row.id)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-all">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Aggregated warning logic banner */}
              {dynamicOverLimit && (
                <div className="mx-5 mb-3 flex items-start gap-2 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>
                    <strong>Budget Limit Alert:</strong> One or more category thresholds have been exceeded. Review upper layout indicator boxes before saving metrics.
                  </span>
                </div>
              )}

              {/* Form Footer */}
              <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
                <button type="button" onClick={addNewRow}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-800 transition-all">
                  <Plus className="w-3.5 h-3.5" />
                  Add row
                </button>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-400">
                    {newRows.length} active row(s) allocated
                  </span>
                  <button type="submit" disabled={isSubmitting || dynamicOverLimit}
                    className={`inline-flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-semibold transition-all active:scale-95
                      ${isSubmitting || dynamicOverLimit
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
                        : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'}`}>
                    {isSubmitting ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Storing data...</> : <><CheckCircle2 className="w-3.5 h-3.5" /> Save Records</>}
                  </button>
                </div>
              </div>
            </form>
          )}

        </div>
      </div>
    </div>
  );
}