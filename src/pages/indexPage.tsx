import {
	FormEditor,
	InlineToolBarDefault,
	type EditorHandle,
} from '@/components/editor/indexEditor';
import { useRef, useState } from 'react';
import { DATA } from '@/constant';
import SignaturePad from 'signature_pad';
import SignatureCanvas from '@/components/signature-canvas';
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogTrigger,
} from '@repo/ui/dialog';
import { Button } from '@repo/ui/button';
import axios from 'axios';
import * as pdfjsLib from 'pdfjs-dist';
import { type OutputData } from '@editorjs/editorjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

export interface EditorJSBlock {
	id?: string;
	type: string;
	data: any;
	tunes?: any;
}

export default function EditorPage() {
	const signaturePadRef = useRef<SignaturePad | null>(null);
	const editorRef = useRef<EditorHandle>(null);
	const [editorData, setEditorData] = useState(DATA);

	const handleSaveFromOutside = () => {
		const base64 = signaturePadRef.current?.toDataURL();
		if (base64) {
			console.log('Chữ ký từ ngoài:', base64);
		}
	};

	const handleClearFromOutside = () => {
		signaturePadRef.current?.clear();
	};

	async function fetchDataPdf(data) {
		try {
			const payload = {
				width: 600,
				height: 900,
				margin: 10,
				content: JSON.stringify(data),
			};

			// Sử dụng import.meta.env nếu bạn đang chạy với Vite
			//const endpoint = process.env.VITE_SERVICE_ENDPOINT as string;

			// Gọi API bằng POST
			const res = await axios.post(
				`http://localhost:35000/editor/convert/jsontopdf`,
				payload,
				{
					headers: { 'Content-Type': 'application/json' },
				},
			);

			console.log('res.data', res.data);

			// Trả về dữ liệu
		} catch (err: any) {
			// Bỏ qua khi request bị huỷ (nếu dùng axios cancel token)
			console.log('err', err);
			if (axios.isCancel(err)) return;
		}
	}

	function generateId(): string {
		return (
			Math.random().toString(36).slice(2, 12) || `${Date.now()}${Math.random()}`
		);
	}

	function extractTextByLines(content) {
		const linesMap = new Map<number, string[]>();

		for (const item of content.items) {
			const y = Math.floor(item.transform[5]);
			const existing = linesMap.get(y) || [];
			existing.push(item.str);
			linesMap.set(y, existing);
		}

		// Sắp xếp từ trên xuống
		const sorted = Array.from(linesMap.entries()).sort((a, b) => b[0] - a[0]);

		// Nối các dòng
		const lines = sorted.map(([_, words]) => words.join(' '));
		return lines;
	}

	const getSignatureLayoutBlock = (): EditorJSBlock => ({
		id: generateId(),
		type: 'layout',
		data: {
			time: Date.now(),
			columns: [
				{
					blocks: [
						{
							id: generateId(),
							type: 'header',
							data: { text: 'ĐẠI DIỆN BÊN A', level: 5 },
						},
						{
							id: generateId(),
							type: 'paragraph',
							data: { text: '(Ký điện tử, chữ ký số hoặc xác nhận qua email)' },
						},
						{ id: generateId(), type: 'signature', data: {} },
					],
				},
				{
					blocks: [
						{
							id: generateId(),
							type: 'header',
							data: { text: 'ĐẠI DIỆN BÊN B', level: 5 },
						},
						{
							id: generateId(),
							type: 'paragraph',
							data: { text: '(Ký điện tử, chữ ký số hoặc xác nhận qua email)' },
						},
						{ id: generateId(), type: 'signature', data: {} },
					],
				},
			],
			version: '2.31.0-rc.7',
		},
		tunes: {
			alignText: { alignment: 'left' },
		},
	});

	function convertTextToBlocks(text: string): OutputData['blocks'] {
		const lines = text
			.split('\n')
			.map((line) => line.trim())
			.filter((line) => line.length > 0);

		const blocks = lines.map((line, index) => {
			if (index === 0) {
				return {
					id: generateId(),
					type: 'header',
					data: { text: line, level: 2 },
					tunes: { alignText: { alignment: 'center' } },
				};
			}
			if (index === 1) {
				return {
					id: generateId(),
					type: 'header',
					data: { text: line, level: 4 },
					tunes: { alignText: { alignment: 'center' } },
				};
			}
			if (index === 2) {
				return {
					id: generateId(),
					type: 'header',
					data: { text: line, level: 3 },
					tunes: { alignText: { alignment: 'center' } },
				};
			}
			if (index === 3) {
				return {
					id: generateId(),
					type: 'paragraph',
					data: { text: line },
					tunes: { alignText: { alignment: 'left' } },
				};
			}

			return {
				id: generateId(),
				type: 'paragraph',
				data: { text: line },
				tunes: { alignText: { alignment: 'left' } },
			};
		});

		return blocks;
	}

	const handlePDFUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		if (!file) return;

		const fileReader = new FileReader();

		fileReader.onload = async function () {
			const typedarray = new Uint8Array(this.result as ArrayBuffer);
			const pdf = await pdfjsLib.getDocument({ data: typedarray }).promise;
			let textContent = '';
			const blocks: any[] = [];

			for (let i = 1; i <= pdf.numPages; i++) {
				const page = await pdf.getPage(i);
				const content = await page.getTextContent();
				const lines = extractTextByLines(content);
				textContent += lines.join('\n') + '\n';

				const opList = await page.getOperatorList();
				const viewport = page.getViewport({ scale: 2 });

				for (let j = 0; j < opList.fnArray.length; j++) {
					const fn = opList.fnArray[j];

					if (
						fn === pdfjsLib.OPS.paintImageXObject ||
						fn === pdfjsLib.OPS.paintXObject
					) {
						const imgName = opList.argsArray[j][0];
						const op = page.objs.get(imgName);

						if (op && op.width && op.height && op.data) {
							const imgCanvas = document.createElement('canvas');
							const imgCtx = imgCanvas.getContext('2d')!;
							imgCanvas.width = op.width;
							imgCanvas.height = op.height;

							const imageData = imgCtx.createImageData(op.width, op.height);
							imageData.data.set(op.data);
							imgCtx.putImageData(imageData, 0, 0);

							const imgBase64 = imgCanvas.toDataURL('image/png');
							blocks.push({
								type: 'image',
								data: {
									file: { url: imgBase64 },
									caption: `Ảnh từ trang ${i}`,
									withBorder: false,
									withBackground: false,
									stretched: false,
								},
							});
						}
					}
				}
			}

			const textBlocks = convertTextToBlocks(textContent);
			const signatureBlock = getSignatureLayoutBlock();

			setEditorData({
				time: Date.now(),
				blocks: [...textBlocks, ...blocks, signatureBlock],
				version: '2.27.0',
			});
		};

		fileReader.readAsArrayBuffer(file);
	};

	return (
		<div className="container mx-auto p-5">
			<div className="pt-[60px] pb-[60px]">
				<FormEditor
					className="w-full"
					tunes={['alignText']}
					toolBar={[...InlineToolBarDefault, 'variable']}
					ref={editorRef}
					initialData={editorData}
				/>

				<div className="mt-[40px] flex">
					<Button
						className="mr-[10px]"
						onClick={async () => {
							const data = await editorRef.current?.save();
							await fetchDataPdf(data);
						}}
					>
						Save
					</Button>

					<Dialog>
						<form>
							<DialogTrigger asChild>
								<Button variant="outline">Signature</Button>
							</DialogTrigger>
							<DialogContent>
								<SignatureCanvas
									ref={signaturePadRef}
									height={500}
									width={400}
									onSave={(data) => console.log('data', data)}
								/>
								<DialogFooter>
									<Button onClick={handleClearFromOutside} variant="outline">
										Clear
									</Button>
									<Button onClick={handleSaveFromOutside}>Save</Button>
								</DialogFooter>
							</DialogContent>
						</form>
					</Dialog>
					<input
						type="file"
						accept="application/pdf"
						onChange={handlePDFUpload}
						className="mb-4"
					/>
				</div>
			</div>
		</div>
	);
}
