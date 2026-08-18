import {
	configOf, createClient
} from '../support/client'
import {
	describe, expect, it
} from 'vitest'
import useForm from '../../src/form'

const png = (name = 'a.png') => new File([ 'bytes' ], name, {
	type: 'image/png',
	lastModified: 1700000000000
})

/**
 * A body carrying a file cannot be JSON, and the encoding is axios's to perform: handed a plain
 * object under a multipart content type it builds the `FormData` itself, then drops the header
 * again so the browser can set the boundary it alone knows. What this module decides is when to
 * ask for that, and what a Laravel back end needs to see once it does.
 */
describe('a submit carrying a file', () => {
	it('asks axios for a multipart body', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			name: 'Ada',
			photo: png()
		}, { client })

		await form.post('/people').promise

		expect(configOf(calls[0]).headers['Content-Type']).toBe('multipart/form-data')
	})

	it('hands over the fields as they are, the file included', async () => {
		const {
			client, calls
		} = createClient()
		const file = png()
		const form = useForm({
			name: 'Ada',
			photo: file
		}, { client })

		await form.post('/people').promise

		expect(calls[0].payload.name).toBe('Ada')
		expect(calls[0].payload.photo).toBeInstanceOf(File)
		expect(calls[0].payload.photo.name).toBe('a.png')
	})

	it('finds a file inside an array of them', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			photos: [
				png('one.png'), png('two.png')
			]
		}, { client })

		await form.post('/people').promise

		expect(configOf(calls[0]).headers['Content-Type']).toBe('multipart/form-data')
	})

	it('finds a file nested inside an object field', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ profile: { avatar: png() } }, { client })

		await form.post('/people').promise

		expect(configOf(calls[0]).headers['Content-Type']).toBe('multipart/form-data')
	})

	it('leaves a submit with no file as JSON', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/people').promise

		expect(configOf(calls[0]).headers['Content-Type']).toBeUndefined()
	})

	it('can be asked for without a file, for an endpoint that always expects one', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/people', { forceFormData: true }).promise

		expect(configOf(calls[0]).headers['Content-Type']).toBe('multipart/form-data')
	})
})

/**
 * PHP fills `$_POST` and `$_FILES` from the request body on a POST and on nothing else, so a
 * multipart `PUT` reaches Laravel with every field empty — no error, no files, a validator that
 * fails on required fields the browser did send. The way round it is the one Laravel's own form
 * helper uses: send POST and name the real verb in the body.
 */
describe('a multipart update', () => {
	it('goes out as a POST naming the verb in _method', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ photo: png() }, { client })

		await form.put('/people/1').promise

		expect(calls[0].action).toBe('post')
		expect(calls[0].route).toBe('/people/1')
		expect(calls[0].payload._method).toBe('put')
	})

	it('spoofs a patch the same way', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ photo: png() }, { client })

		await form.patch('/people/1').promise

		expect(calls[0].action).toBe('post')
		expect(calls[0].payload._method).toBe('patch')
	})

	it('leaves a put with no file alone, since Laravel reads a JSON body on any verb', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.put('/people/1').promise

		expect(calls[0].action).toBe('put')
		expect(calls[0].payload._method).toBeUndefined()
	})
})

/**
 * axios drops a null before its serializer ever sees it, so a field cleared by the user would
 * arrive absent rather than empty — and an update that means "remove my bio" would silently keep
 * it. An empty string is what a browser's own form sends for a cleared input, and what Laravel's
 * `ConvertEmptyStringsToNull` middleware turns back into null on arrival.
 */
describe('a null field in a multipart body', () => {
	it('is sent as an empty string', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			bio: null,
			photo: png()
		}, { client })

		await form.post('/people').promise

		expect(calls[0].payload.bio).toBe('')
	})

	it('is sent as an empty string when nested inside a field', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			address: { line2: null },
			photo: png()
		}, { client })

		await form.post('/people').promise

		expect(calls[0].payload.address.line2).toBe('')
	})

	/** Dropped instead, the entries after it would shift down an index on the way in. */
	it('keeps its place inside an array', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			scores: [
				1, null, 3
			],
			photo: png()
		}, { client })

		await form.post('/people').promise

		expect(calls[0].payload.scores).toEqual([
			1, '', 3
		])
	})

	it('is still a null on a submit that stays JSON', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ bio: null }, { client })

		await form.post('/people').promise

		expect(calls[0].payload.bio).toBeNull()
	})
})

/**
 * A `get` and a `delete` carry their fields in the query string, which has nowhere to put a file
 * and no encoding that would survive one. There is no request to send, so the submit is refused
 * where the call site can see it rather than sent as something the server cannot read.
 */
describe('a file on a verb with no body', () => {
	it('is refused rather than serialised into a query string', () => {
		const { client } = createClient()
		const form = useForm({ photo: png() }, { client })

		expect(() => form.get('/people')).toThrow(/query string|no body|file/i)
	})

	it('is refused on a delete too', () => {
		const { client } = createClient()
		const form = useForm({ photo: png() }, { client })

		expect(() => form.delete('/people/1')).toThrow(/query string|no body|file/i)
	})

	/** Nothing was sent, so nothing is coming to release the flag the submit had already set. */
	it('leaves the form able to submit again', () => {
		const { client } = createClient()
		const form = useForm({ photo: png() }, { client })

		expect(() => form.get('/people')).toThrow()
		expect(form.processing).toBe(false)
	})
})

describe('upload progress', () => {
	const uploading = () => {
		const {
			client, calls
		} = createClient(async call => {
			const config = configOf(call)

			config.onUploadProgress?.({
				loaded: 512,
				total: 1024
			})

			return { data: {} }
		})

		return {
			client,
			calls
		}
	}

	it('is null on a form that has not submitted', () => {
		const { client } = createClient()
		const form = useForm({ photo: png() }, { client })

		expect(form.progress).toBeNull()
	})

	it('reports how far a multipart body has got', async () => {
		const seen: (number | null)[] = []
		const { client } = uploading()
		const form = useForm({ photo: png() }, { client })

		const request = form.post('/people')

		seen.push(form.progress)

		await request.promise

		expect(seen).toEqual([ 50 ])
	})

	it('goes back to null once the submit settles', async () => {
		const { client } = uploading()
		const form = useForm({ photo: png() }, { client })

		await form.post('/people').promise

		expect(form.progress).toBeNull()
	})

	it('stays null through a submit that carries no file', async () => {
		const { client } = uploading()
		const form = useForm({ name: 'Ada' }, { client })

		const request = form.post('/people')
		const during = form.progress

		await request.promise

		expect(during).toBeNull()
	})

	it('hands the axios event to a handler the call site passed', async () => {
		const events: { loaded: number }[] = []
		const { client } = uploading()
		const form = useForm({ photo: png() }, { client })

		await form.post('/people', { onUploadProgress: event => events.push(event) }).promise

		expect(events).toHaveLength(1)
		expect(events[0].loaded).toBe(512)
	})
})

/**
 * A file has no own enumerable keys, so the structural walk that decides dirtiness reads any two
 * of them as identical: choosing a file would never mark the form dirty. Identity is no answer
 * either — the baseline holds a clone of whatever the field held, never the same object, so
 * comparing by reference would leave every file field dirty from the moment it was snapshotted.
 * What is left is what the two describe.
 */
describe('a file field', () => {
	it('is clean while it holds the file it was built with', () => {
		const { client } = createClient()
		const form = useForm({ photo: png() }, { client })

		expect(form.isDirty).toBe(false)
	})

	it('is dirty once it holds a different file', () => {
		const { client } = createClient()
		const form = useForm({ photo: png('one.png') }, { client })

		form.photo = png('two.png')

		expect(form.isDirty).toBe(true)
	})

	it('is dirty once a file lands on a field that had none', () => {
		const { client } = createClient()
		const form = useForm({ photo: null as File | null }, { client })

		form.photo = png()

		expect(form.isDirty).toBe(true)
	})

	it('is clean again when the file is put back', () => {
		const { client } = createClient()
		const form = useForm({ photo: png('one.png') }, { client })

		form.photo = png('two.png')
		form.photo = png('one.png')

		expect(form.isDirty).toBe(false)
	})

	it('is dirty when the file is replaced by an object that is not one', () => {
		const { client } = createClient()
		const form = useForm({ photo: png() as unknown as object }, { client })

		form.photo = {}

		expect(form.isDirty).toBe(true)
	})
})
